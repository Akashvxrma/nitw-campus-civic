// FR-23: the campus directory and "report wrong contact info".
import { CONTACT_FLAG_LIMIT, ConflictError, NotFoundError, type AuthUser, type Category, type Department, type Directory, type PublicIdZoneCode } from '@nitw/shared';
import type { D1Database } from '@cloudflare/workers-types';
import type { Config } from '../../shared/config';
import { isUniqueViolation } from '../../shared/db/guarded';
import { contactFlagHmac, scopedPseudonym } from '../../shared/escrow';
import { consume } from '../../shared/rate-limit';
import { contactExists, insertContactReport, listContacts } from './repository';

const HOSTEL_ZONES = ['MHOST', 'OHOSP', 'LHOST'];

export function departmentOf(c: { department: Department | null; category: Category | null; zoneCode: string | null }): Department {
  if (c.department) return c.department;
  if (c.category === 'WIFI_NETWORK') return 'CISC';
  if (c.category === 'SAFETY_HAZARD') return 'SECURITY';
  if (c.category === 'MESS_HYGIENE' || (c.zoneCode && HOSTEL_ZONES.includes(c.zoneCode))) return 'HOSTELS';
  return c.zoneCode ? 'ESTATE' : 'CAMPUS_SERVICES';
}

export async function getDirectory(db: D1Database): Promise<Directory> {
  const rows = await listContacts(db);
  return {
    entries: rows.map((c) => ({
      id: c.id, department: departmentOf(c), zoneCode: c.zoneCode as PublicIdZoneCode | null, category: c.category, tier: c.tier,
      roleTitle: c.roleTitle, officeName: c.officeName, officerName: c.officerName, email: c.email, phone: c.phone,
      whatsappEnabled: c.whatsappEnabled, slaAckHours: c.slaAckHours, slaResolveHours: c.slaResolveHours,
      verified: c.verifiedAt !== null, verifiedAt: c.verifiedAt?.getTime() ?? null,
    })),
  };
}

export async function flagContact(config: Config, user: AuthUser, contactId: string, note: string) {
  const key = config.ESCROW_ENCRYPTION_KEY;
  await consume(config.DB, `contact-flag:${await scopedPseudonym('quota', user.id, key)}`, CONTACT_FLAG_LIMIT);
  if (!(await contactExists(config.DB, contactId))) throw new NotFoundError('Contact not found');
  try {
    await insertContactReport(config.DB, { contactId, reporterHmac: await contactFlagHmac(user.id, contactId, key), note: note || null });
  } catch (error) {
    if (isUniqueViolation(error, 'contact_reports.reporter_hmac')) throw new ConflictError('You have already reported this contact');
    throw error;
  }
  return { ok: true as const };
}
