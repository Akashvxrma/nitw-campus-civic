// The Tier 1..4 campus matrix for local development. Every row is an UNVERIFIED placeholder (verified_at NULL):
// the institute has not confirmed these offices or addresses. Existing rows are never overwritten.
import type { D1Database } from '@cloudflare/workers-types';
import { PUBLIC_ID_ZONE_CODES, slaHours, type Category, type Department, type PublicIdZoneCode, type Severity } from '@nitw/shared';

const HOSTELS: readonly PublicIdZoneCode[] = ['MHOST', 'OHOSP', 'LHOST'];

type Entry = { zone: PublicIdZoneCode | null; category: Category | null; tier: 1 | 2 | 3 | 4; role: string; office: string };

/** Category desks that serve the whole campus; they outrank the zone rows. */
const DESKS: [Category, string, string, string, string][] = [
  ['WIFI_NETWORK', 'Network Technician', 'CISC Helpdesk', 'CISC In-charge', 'cisc'],
  ['MESS_HYGIENE', 'Mess Supervisor', 'Hostel Mess Office', 'Mess Warden', 'mess'],
  ['SAFETY_HAZARD', 'Duty Security Supervisor', 'Campus Security', 'Security Officer', 'security'],
];

export function contactMatrix(): Entry[] {
  const zones = PUBLIC_ID_ZONE_CODES.flatMap((zone): Entry[] => {
    const hostel = HOSTELS.includes(zone);
    return [
      { zone, category: null, tier: 1, role: hostel ? 'Hostel Caretaker' : 'Junior Engineer', office: hostel ? `${zone} Hostel Office` : `Estate Office (${zone})` },
      { zone, category: null, tier: 2, role: hostel ? 'Warden' : 'Assistant Engineer', office: hostel ? `${zone} Warden Office` : `Estate Office (${zone})` },
      { zone, category: null, tier: 3, role: hostel ? 'Chief Warden' : 'Dean (Planning & Development)', office: hostel ? "Chief Warden's Office" : "Dean PD's Office" },
    ];
  });
  const desks = DESKS.flatMap(([category, first, office, second]): Entry[] => [
    { zone: null, category, tier: 1, role: first, office },
    { zone: null, category, tier: 2, role: second, office },
  ]);
  return [
    ...zones,
    ...desks,
    { zone: null, category: 'MESS_HYGIENE', tier: 3, role: 'Dean (Student Welfare)', office: "Dean SW's Office" },
    { zone: null, category: null, tier: 4, role: 'Registrar', office: "Registrar's Office" },
  ];
}

/** Directory entries that are not escalation rungs (tier 0). Campus numbers stay empty until NITW confirms them. */
const SERVICES: [key: string, department: Department, role: string, office: string, phone: string | null][] = [
  ['security-control', 'SECURITY', 'Security Control Room', 'Campus Security', null],
  ['dispensary', 'DISPENSARY', 'Medical Officer on duty', 'NITW Dispensary', null],
  ['emergency', 'HELPLINES', 'Emergency (police, fire, medical)', 'National Emergency Number', '112'],
  ['ambulance', 'HELPLINES', 'Ambulance', 'State Ambulance Service', '108'],
  ['anti-ragging', 'HELPLINES', 'Anti-ragging helpline', 'UGC Anti-Ragging', '1800-180-5522'],
];

const SEVERITY_BY_TIER: Record<number, Severity> = { 1: 'low', 2: 'medium', 3: 'high', 4: 'high' };
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Returns how many rows were new. Zones must be seeded first (foreign key). */
export async function seedEscalationContacts(db: D1Database): Promise<number> {
  const statements = contactMatrix().map((e) => {
    const sla = slaHours(e.category ?? 'OTHER', SEVERITY_BY_TIER[e.tier]!);
    const key = `${e.tier}:${e.zone ?? '*'}:${e.category ?? '*'}`;
    return db
      .prepare(
        `INSERT OR IGNORE INTO escalation_contacts (id, zone_code, category, tier, role_title, office_name, officer_name, email, phone,
           whatsapp_enabled, sla_ack_hours, sla_resolve_hours, verified_at, active) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL, 0, ?, ?, NULL, 1)`,
      )
      .bind(`seed:${key}`, e.zone, e.category, e.tier, e.role, e.office, `placeholder.${slug(`${e.role}-${e.zone ?? e.category ?? 'campus'}`)}@nitw.ac.in`, sla.ack, sla.resolve);
  });
  const services = SERVICES.map(([key, department, role, office, phone]) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO escalation_contacts (id, tier, role_title, office_name, phone, sla_ack_hours, sla_resolve_hours, department, active)
           VALUES (?, 0, ?, ?, ?, 1, 24, ?, 1)`,
      )
      .bind(`service:${key}`, role, office, phone, department),
  );
  const results = await db.batch([...statements, ...services]);
  return results.reduce((n, r) => n + r.meta.changes, 0);
}
