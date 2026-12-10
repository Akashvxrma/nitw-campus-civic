import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { QueryState } from '../../components/QueryState';
import '../../styles/insights.css';
import { AdminGate } from './AdminGate';
import { ContactEditor } from './ContactEditor';
import { OverrideForm } from './OverrideForm';
import { useSpatialStatus } from './queries';

function Console() {
  const status = useSpatialStatus();
  const [q, setQ] = useState('');
  if (!status.data) return <QueryState error={status.error} retry={() => void status.refetch()} />;
  const { sourceSha, buildings, unnamedBuildings, abandoned, assets, diff, overrides, pendingContactFlags, contacts } = status.data;
  const needle = q.trim().toLowerCase();
  const shown = contacts
    .filter((c) => !needle || `${c.officeName} ${c.roleTitle} ${c.zoneCode ?? ''} ${c.category ?? ''}`.toLowerCase().includes(needle))
    .sort((a, b) => b.openReports - a.openReports);
  const tiles: [string, number][] = [
    ['Buildings', buildings], ['Unnamed', unnamedBuildings], ['Decommissioned', abandoned], ['Assets seeded', assets], ['Contact flags', pendingContactFlags],
  ];

  return (
    <section className="insights" aria-labelledby="spatial-title">
      <header>
        <p><Link to="/admin" className="crumb"><ArrowLeft size={16} />Moderation</Link></p>
        <h1 id="spatial-title">Spatial catalogue and contacts</h1>
        <p className="hint mono">nitw.map data checksum: {sourceSha ? sourceSha.slice(0, 16) : 'not seeded'}</p>
      </header>
      <dl className="kpis auto">{tiles.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className="panel">
        <h2>Bundled map against the database</h2>
        <p>{diff.added} to add · {diff.retired.length} retired · {diff.renamed} renamed</p>
        {diff.retired.map((r) => <p key={r.osmAnchor} className="problem">Re-anchor OSM ID {r.osmAnchor} ({r.issues} issues)</p>)}
        {(diff.added > 0 || diff.renamed > 0) && <p className="hint">Run the database seed to apply.</p>}
      </div>
      <OverrideForm overrides={overrides} />
      <section className="stack" aria-label="Escalation contacts">
        <h2>Escalation contacts ({contacts.filter((c) => c.verifiedAt).length} of {contacts.length} verified)</h2>
        <label>Find a contact<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <ul className="queue-list">{shown.map((c) => <ContactEditor key={c.id} contact={c} />)}</ul>
      </section>
    </section>
  );
}

export function SpatialPage() {
  return <AdminGate redirect="/admin/spatial"><Console /></AdminGate>;
}
