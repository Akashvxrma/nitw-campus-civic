// The campus escalation matrix. A row's NULL zone or category means "any"; the most specific row wins.
import type { D1Database } from '@cloudflare/workers-types';
import type { LadderContact } from '@nitw/shared';

export type Contact = LadderContact & { id: string };

type Row = {
  id: string; tier: number; role_title: string; office_name: string; officer_name: string | null; email: string | null;
  phone: string | null; whatsapp_enabled: number; verified_at: number | null;
};

/** At most one contact per tier, tiers ascending. */
export async function findLadder(db: D1Database, zoneCode: string, category: string): Promise<Contact[]> {
  const { results } = await db
    .prepare(
      `SELECT id, tier, role_title, office_name, officer_name, email, phone, whatsapp_enabled, verified_at FROM escalation_contacts
       WHERE active = 1 AND tier >= 1 AND (zone_code = ?1 OR zone_code IS NULL) AND (category = ?2 OR category IS NULL)
       ORDER BY tier, (category IS NOT NULL) DESC, (zone_code IS NOT NULL) DESC, id`,
    )
    .bind(zoneCode, category)
    .all<Row>();
  const byTier = new Map<number, Contact>();
  for (const r of results) {
    if (byTier.has(r.tier)) continue;
    byTier.set(r.tier, {
      id: r.id, tier: r.tier, roleTitle: r.role_title, officeName: r.office_name, officerName: r.officer_name, email: r.email,
      phone: r.phone, whatsappEnabled: Boolean(r.whatsapp_enabled), verified: r.verified_at !== null,
    });
  }
  return [...byTier.values()];
}

/** R12/R13: email goes only to an office address a moderator has verified, never to a seeded placeholder. */
export const mailable = (contact: Contact | undefined): string | null => (contact?.verified && contact.email ? contact.email : null);

export const findContact = async (db: D1Database, zoneCode: string, category: string, tier: number) =>
  (await findLadder(db, zoneCode, category)).find((c) => c.tier === tier);

export const toPublicContact = ({ tier, roleTitle, officeName, officerName, email, phone, whatsappEnabled, verified }: Contact): LadderContact => ({
  tier, roleTitle, officeName, officerName, email, phone, whatsappEnabled, verified,
});
