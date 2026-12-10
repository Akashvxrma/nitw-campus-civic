import { DEPARTMENTS, PUBLIC_ID_ZONE_CODES, type Department, type Directory } from '@nitw/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { QueryState } from '../../components/QueryState';
import { api } from '../../lib/api-client';
import { unwrap } from '../../lib/errors';
import '../../styles/insights.css';
import { CATEGORY_LABELS } from '../map/labels';
import { DEPARTMENT_LABELS, EntryCard } from './EntryCard';

/** FR-23: instant search and department chips over the whole directory (it is a few dozen rows). */
export function DirectoryPage() {
  const directory = useQuery({ queryKey: ['directory'], queryFn: () => unwrap<Directory>(api.api.directory.$get()) });
  const [q, setQ] = useState('');
  const [department, setDepartment] = useState<Department | null>(null);
  const [zone, setZone] = useState('');
  if (!directory.data) return <QueryState error={directory.error} retry={() => void directory.refetch()} />;

  const needle = q.trim().toLowerCase();
  const shown = directory.data.entries.filter(
    (e) =>
      (!department || e.department === department) &&
      (!zone || e.zoneCode === zone) &&
      (!needle ||
        [e.officeName, e.roleTitle, e.officerName, e.phone, e.email, e.zoneCode, e.category && CATEGORY_LABELS[e.category], DEPARTMENT_LABELS[e.department]]
          .join(' ').toLowerCase().includes(needle)),
  );

  return (
    <section className="insights" aria-labelledby="directory-title">
      <header>
        <h1 id="directory-title">Directory</h1>
        <p className="hint">In an emergency call 112.</p>
      </header>
      <div className="queue-filters">
        <label>Search<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Office, role, department" /></label>
        <label>Zone
          <select value={zone} onChange={(e) => setZone(e.target.value)}>
            <option value="">All</option>
            {PUBLIC_ID_ZONE_CODES.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
      </div>
      <div className="chips" role="group" aria-label="Department">
        {DEPARTMENTS.map((d) => (
          <button key={d} type="button" aria-pressed={department === d} onClick={() => setDepartment(department === d ? null : d)}>
            {DEPARTMENT_LABELS[d]}
          </button>
        ))}
      </div>
      <p className="hint" role="status">{shown.length} {shown.length === 1 ? 'contact' : 'contacts'}</p>
      <ul className="tiles">{shown.map((e) => <EntryCard key={e.id} entry={e} />)}</ul>
    </section>
  );
}
