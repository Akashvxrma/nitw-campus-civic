// Survey change lists applied to the curated files, the way backend/src/app/changes.py applies them on
// approval. tests/survey-changes.test.js runs the backend's cases against this copy so the two can't drift.

export const FILES = ['places.json', 'rooms.json', 'paths.json', 'features.json', 'construction.json', 'tags.json'];
const GEO = new Set(['paths.json', 'features.json']);
const MAX_CHANGES = 500;

const props = (file, record) => (GEO.has(file) ? record?.properties : record);
const records = (file, blob) => (GEO.has(file) ? blob.features : blob);
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function identity(file, record) {
  const p = props(file, record);
  if (!plain(p)) return null;
  if (file === 'places.json' || file === 'tags.json') return p.anchor ?? null;
  if (file === 'rooms.json') {
    if (p.kind === 'cluster' && typeof p.name === 'string') return JSON.stringify(['cluster', p.anchor, p.floor, p.name]);
    return p.room ? JSON.stringify(['room', p.anchor, p.floor, String(p.room)]) : null;
  }
  return p.id ?? null;
}

// Fields the survey form doesn't know about survive an edit.
const merge = (file, old, next) => (GEO.has(file)
  ? { ...old, ...next, properties: { ...(old.properties ?? {}), ...next.properties } }
  : { ...old, ...next });

export function applyChanges(curated, changes) {
  const ops = [];
  for (const { file, record } of changes) {
    curated[file] ??= GEO.has(file) ? { type: 'FeatureCollection', features: [] } : [];
    const rows = records(file, curated[file]);
    const key = identity(file, record);
    const at = key === null ? -1 : rows.findIndex(row => identity(file, row) === key);
    if (at < 0) { rows.push(record); ops.push('add'); } else { rows[at] = merge(file, rows[at], record); ops.push('edit'); }
  }
  return { curated, ops };
}

// What arrives by postMessage is checked before anything touches the map's data.
export function checkChanges(value) {
  if (!Array.isArray(value) || value.length > MAX_CHANGES) return null;
  const clean = [];
  for (const change of value) {
    if (!plain(change) || !FILES.includes(change.file) || !plain(change.record)) return null;
    if (GEO.has(change.file) && !plain(change.record.properties)) return null;
    clean.push({ file: change.file, record: change.record });
  }
  return clean;
}
