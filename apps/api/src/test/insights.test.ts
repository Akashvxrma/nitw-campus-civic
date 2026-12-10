// FR-20 to FR-23 and FR-28: pulse, CSV export, profiles, directory, contacts and local building names.
import { CSV_COLUMNS, type BlockProfile, type Directory, type Pulse, type SpatialStatus, type TopicReport, type ZoneProfile } from '@nitw/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { exportCsv } from '../features/reports/service';
import { seedSpatial } from '../features/spatial/seed';
import { csvCell } from '../shared/csv';
import { logger } from '../shared/logger';
import { fileIssue } from './lifecycle-helpers';
import { resolve, water } from './part5-helpers';
import { setup6, type World6 } from './part6-helpers';
import { call } from './report-helpers';

vi.spyOn(logger, 'info').mockImplementation(() => {});
vi.spyOn(logger, 'error').mockImplementation(() => {});

let w: World6;
beforeAll(async () => {
  w = await setup6();
});
afterAll(() => w.test.dispose());

const get = async <T>(path: string, token: string | null = null) => (await (await call(w.env, token, 'GET', path)).json()) as T;
const patch = (path: string, json: Record<string, unknown>, token = w.admin.token) => call(w.env, token, 'PATCH', path, { json });

describe('pulse', () => {
  it('reports "insufficient sample" (null medians) below five closed issues, then real numbers', async () => {
    const filed = [];
    for (let i = 0; i < 6; i++) filed.push(await water(w));
    for (const { publicId } of filed.slice(0, 4)) await resolve(w, publicId);
    const four = await get<Pulse>('/api/pulse');
    expect(four.kpis).toMatchObject({ total: 6, open: 2, closedSample: 4, medianAckHours: null, medianResolveHours: null, slaMetPct: null });
    await resolve(w, filed[4]!.publicId);
    const five = await get<Pulse>('/api/pulse?zone=MHOST');
    expect(five.kpis.closedSample).toBe(5);
    expect(five.kpis.medianResolveHours).toEqual(expect.any(Number));
    expect(five.kpis.slaMetPct).toBe(100);
    expect(five.weekly).toHaveLength(12);
    expect(five.weekly.at(-1)).toMatchObject({ opened: 6, resolved: 5 });
    expect(five.zones.map((z) => z.zoneCode)).toHaveLength(7);
    expect(five.zones[0]!.zoneCode).toBe('MHOST');
    expect((await call(w.env, null, 'GET', '/api/pulse?zone=NOPE')).status).toBe(422);
  });
});

describe('thematic reports and CSV', () => {
  it('guards every formula prefix and quotes separators', () => {
    for (const prefix of ['=', '+', '-', '@', '\t']) expect(csvCell(`${prefix}cmd`)).toBe(`'${prefix}cmd`);
    expect(csvCell('=HYPERLINK("a","b")')).toBe('"\'=HYPERLINK(""a"",""b"")"');
    expect(csvCell(-1)).toBe('-1');
    expect(csvCell(null)).toBe('');
  });

  it('exports exactly the listed columns with no PII, neutralising an =cmd building name', async () => {
    const reporter = await w.student();
    await fileIssue(w.env, reporter, { category: 'WATER_SUPPLY', title: 'SECRET-TITLE', description: 'SECRET-BODY', roomLabel: 'SECRET-ROOM' });
    expect((await patch('/api/admin/spatial/overrides', { osmAnchor: 'relation/3169451', name: '=cmd|calc!A1' })).status).toBe(200);
    const res = await call(w.env, null, 'GET', '/api/reports/drinking-water/export.csv');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    expect(res.headers.get('Content-Disposition')).toMatch(/attachment; filename="nitw-drinking-water-.*\.csv"/);
    const csv = await res.text();
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe(CSV_COLUMNS.join(','));
    expect(lines).toHaveLength(8);
    expect(csv).toContain(",'=cmd|calc!A1,");
    expect(csv).not.toMatch(/(^|,)=cmd/m);
    for (const leak of ['SECRET', reporter.id, reporter.name, '@', 'Test student', 'Dev ']) expect(csv).not.toContain(leak);
    const hmacs = await w.test.db.prepare('SELECT reporter_hmac AS h, issue_id AS i FROM issue_reports WHERE reporter_hmac IS NOT NULL').all<{ h: string; i: string }>();
    for (const { h, i } of hmacs.results) expect(csv.includes(h) || csv.includes(i)).toBe(false);
    await patch('/api/admin/spatial/overrides', { osmAnchor: 'relation/3169451', name: null });
  });

  it('pages by keyset without dropping or repeating a row', async () => {
    const paged = await new Response(exportCsv(w.test.db, 'drinking-water', 2)).text();
    const whole = await new Response(exportCsv(w.test.db, 'drinking-water')).text();
    const ids = (csv: string) => csv.trimEnd().split('\r\n').slice(1).map((l) => l.split(',')[0]);
    expect(ids(paged)).toEqual(ids(whole));
    expect(new Set(ids(paged)).size).toBe(7);
  });

  it('summarises a topic and refuses an unknown one', async () => {
    const report = await get<TopicReport>('/api/reports/drinking-water');
    expect(report).toMatchObject({ total: 7, open: 2, resolved: 5, byZone: [{ zoneCode: 'MHOST', total: 7, open: 2 }] });
    expect(report.byBlock[0]).toMatchObject({ osmAnchor: 'relation/3169451', total: 7 });
    expect((await get<TopicReport>('/api/reports/monsoon-drains')).total).toBe(0);
    expect((await call(w.env, null, 'GET', '/api/reports/everything')).status).toBe(422);
  });

  it('obeys private mode', async () => {
    const closed = { ...w.env, PUBLIC_READ_ENABLED: 'false' };
    for (const path of ['/api/pulse', '/api/reports/drinking-water', '/api/reports/drinking-water/export.csv', '/api/zones', '/api/zones/MHOST', '/api/blocks/relation-3169451', '/api/directory']) {
      expect((await call(closed, null, 'GET', path)).status, path).toBe(401);
    }
  });
});

describe('zone and block profiles', () => {
  it('groups a hostel’s issues with floors, scorecard and contacts', async () => {
    const zone = await get<ZoneProfile>('/api/zones/MHOST');
    expect(zone.scorecard.total).toBe(7);
    expect(zone.active).toHaveLength(2);
    expect(zone.blocks[0]).toMatchObject({ osmAnchor: 'relation/3169451', open: 2, total: 7 });
    expect(zone.contacts.map((c) => c.tier)).toEqual([1, 2, 3, 4]);
    const block = await get<BlockProfile>('/api/blocks/relation-3169451');
    expect(block).toMatchObject({ zoneCode: 'MHOST', isAbandoned: false, notice: null, levels: 10 });
    expect(block.active[0]!.floorLevel).toBe(2);
    expect((await call(w.env, null, 'GET', '/api/blocks/way-1')).status).toBe(404);
    expect((await call(w.env, null, 'GET', '/api/blocks/way%2F360991762')).status).toBe(422);
  });

  it('marks a decommissioned block and hands it to the Estate Office', async () => {
    const block = await get<BlockProfile>('/api/blocks/way-360991762');
    expect(block.isAbandoned).toBe(true);
    expect(block.notice).toContain('abandoned');
    expect(block.contacts[0]!.officeName).toBe('Estate Office (UTIL)');
  });
});

describe('directory and contact verification (R13)', () => {
  const contactId = 'seed:1:MHOST:*';
  const entry = async () => (await get<Directory>('/api/directory')).entries.find((e) => e.id === contactId)!;

  it('lists services and helplines without putting them on any escalation ladder', async () => {
    const { entries } = await get<Directory>('/api/directory');
    expect(new Set(entries.map((e) => e.department))).toEqual(new Set(['CAMPUS_SERVICES', 'HOSTELS', 'ESTATE', 'CISC', 'DISPENSARY', 'SECURITY', 'HELPLINES']));
    expect((await get<ZoneProfile>('/api/zones/CENT')).contacts.every((c) => c.tier >= 1)).toBe(true);
  });

  it('takes one "wrong info" report per person and clears it when a moderator verifies', async () => {
    const student = await w.student();
    const report = () => call(w.env, student.token, 'POST', `/api/directory/${contactId}/flag`, { json: { note: 'Old number' } });
    expect((await report()).status).toBe(201);
    expect((await report()).status).toBe(409);
    expect((await call(w.env, student.token, 'POST', '/api/directory/nope/flag', { json: {} })).status).toBe(404);
    expect(await get<SpatialStatus>('/api/admin/spatial/status', w.admin.token)).toMatchObject({ pendingContactFlags: 1 });

    expect((await entry()).verifiedAt).toBeNull();
    expect((await patch(`/api/admin/contacts/${contactId}`, { officerName: 'R. Rao' }, student.token)).status).toBe(403);
    expect((await patch(`/api/admin/contacts/${contactId}`, { email: 'not-an-email' })).status).toBe(422);
    const before = Date.now();
    expect((await patch(`/api/admin/contacts/${contactId}`, { officerName: 'R. Rao', phone: '+91 870 246 0000', slaResolveHours: 72 })).status).toBe(200);
    const verified = await entry();
    expect(verified).toMatchObject({ verified: true, officerName: 'R. Rao', slaResolveHours: 72 });
    expect(verified.verifiedAt!).toBeGreaterThanOrEqual(before);
    expect(await get<SpatialStatus>('/api/admin/spatial/status', w.admin.token)).toMatchObject({ pendingContactFlags: 0 });
    // The same person may report it again once it has been reviewed.
    expect((await report()).status).toBe(201);
  });
});

describe('spatial console (FR-28)', () => {
  it('summarises the bundled map and keeps local names across a re-seed', async () => {
    const status = await get<SpatialStatus>('/api/admin/spatial/status', w.admin.token);
    expect(status).toMatchObject({ sourceSha: 'test', buildings: 162, unnamedBuildings: 76, diff: { added: 0, retired: [], renamed: 0 } });
    expect(status.abandoned).toBeGreaterThanOrEqual(6);
    expect((await call(w.env, w.resolver.token, 'GET', '/api/admin/spatial/status')).status).toBe(403);

    await patch('/api/admin/spatial/overrides', { osmAnchor: 'relation/3169451', name: 'Ramaapa Hall', aliases: ['RMP'] });
    await seedSpatial(w.test.db, 'test');
    expect((await get<BlockProfile>('/api/blocks/relation-3169451')).name).toBe('Ramaapa Hall');
    expect((await get<BlockProfile>('/api/blocks/relation-3169451')).aliases).toContain('RMP');
    expect((await patch('/api/admin/spatial/overrides', { osmAnchor: 'way/999999', name: 'Nope' })).status).toBe(404);
  });

  it('routes a safety hazard at a decommissioned block to the Estate zone', async () => {
    const { centroid, describeAssets } = await import('@nitw/shared/spatial');
    const { campusData } = await import('@nitw/shared/campus');
    const point = centroid(describeAssets(campusData).get('way/360991762')!.geometry);
    const publicId = await fileIssue(w.env, await w.student(), { category: 'SAFETY_HAZARD', point, floorLevel: null, roomLabel: '', landmarkNote: 'Front steps' });
    expect(publicId).toContain('-UTIL-');
  });
});
