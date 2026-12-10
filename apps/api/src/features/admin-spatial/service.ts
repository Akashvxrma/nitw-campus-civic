// FR-28: what the seeded catalogue holds against the bundled nitw.map, local names, and the contact matrix.
// vendor/nitw.map is only ever read.
import { NotFoundError, type AuthUser, type ContactPatchInput, type PublicIdZoneCode, type SpatialOverrideInput, type SpatialStatus } from '@nitw/shared';
import { campusData } from '@nitw/shared/campus';
import { describeAssets } from '@nitw/shared/spatial';
import type { D1Database } from '@cloudflare/workers-types';
import type { Config } from '../../shared/config';
import * as repo from './repository';

let bundled: ReturnType<typeof describeAssets> | undefined;
const bundledAssets = () => (bundled ??= describeAssets(campusData));

export async function getSpatialStatus(db: D1Database): Promise<SpatialStatus> {
  const [assets, issueCounts, overrides, contacts, reports] = await Promise.all([
    repo.listAssets(db), repo.issueCountsByAnchor(db), repo.listOverrides(db), repo.listAllContacts(db), repo.listOpenContactReports(db),
  ]);
  const source = bundledAssets();
  const seeded = new Set(assets.map((a) => a.osmAnchor));
  const buildings = campusData.buildings.features;
  return {
    sourceSha: assets.find((a) => a.sha)?.sha ?? null,
    buildings: buildings.length,
    unnamedBuildings: buildings.filter((b) => !b.properties.name).length,
    abandoned: assets.filter((a) => a.isAbandoned).length,
    assets: assets.length,
    diff: {
      added: [...source.keys()].filter((anchor) => !seeded.has(anchor)).length,
      retired: assets
        .filter((a) => !source.has(a.osmAnchor))
        .map((a) => ({ osmAnchor: a.osmAnchor, issues: issueCounts.find((c) => c.osmAnchor === a.osmAnchor)?.value ?? 0 })),
      renamed: assets.filter((a) => source.has(a.osmAnchor) && source.get(a.osmAnchor)!.osmName !== a.osmName).length,
    },
    overrides,
    pendingContactFlags: reports.length,
    contacts: contacts.map((c) => {
      const open = reports.filter((r) => r.contactId === c.id);
      return {
        id: c.id, category: c.category, tier: c.tier, roleTitle: c.roleTitle, officeName: c.officeName, officerName: c.officerName,
        email: c.email, phone: c.phone, slaAckHours: c.slaAckHours, slaResolveHours: c.slaResolveHours,
        zoneCode: c.zoneCode as PublicIdZoneCode | null, verifiedAt: c.verifiedAt?.getTime() ?? null,
        openReports: open.length, reportNotes: open.flatMap((r) => (r.note ? [r.note] : [])),
      };
    }),
  };
}

export async function saveOverride(config: Config, user: AuthUser, { osmAnchor, name, aliases }: SpatialOverrideInput) {
  const known = await repo.listAssets(config.DB);
  const source = bundledAssets().get(osmAnchor);
  if (!source || !known.some((a) => a.osmAnchor === osmAnchor)) throw new NotFoundError('No such place in the campus catalogue');
  const shown = { overrideName: name ?? source.overrideName, aliases: [...new Set([...source.aliases, ...aliases])] };
  const row = name === null && !aliases.length ? null : { osmAnchor, name, aliases, updatedBy: user.id, updatedAt: new Date() };
  await repo.writeOverride(config.DB, osmAnchor, shown, row);
  return { osmAnchor, name: shown.overrideName ?? source.osmName };
}

export async function patchContact(config: Config, id: string, { verified, ...fields }: ContactPatchInput) {
  const verifiedAt = verified ? new Date() : null;
  if (!(await repo.updateContact(config.DB, id, { ...fields, verifiedAt }))) throw new NotFoundError('Contact not found');
  return { id, verifiedAt: verifiedAt?.getTime() ?? null };
}
