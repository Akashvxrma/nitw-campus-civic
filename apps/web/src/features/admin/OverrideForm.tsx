import type { SpatialStatus } from '@nitw/shared';
import { Building2 } from 'lucide-react';
import { useState } from 'react';
import { userMessage } from '../../lib/errors';
import { useSaveOverride } from './queries';

/** Local names and aliases; vendor/nitw.map is never written. An empty name removes the override. */
export function OverrideForm({ overrides }: { overrides: SpatialStatus['overrides'] }) {
  const save = useSaveOverride();
  const [anchor, setAnchor] = useState('');
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  return (
    <form className="panel" aria-label="Building names"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ osmAnchor: anchor.trim(), name: name.trim() || null, aliases: aliases.split(',').map((a) => a.trim()).filter(Boolean) });
      }}>
      <h2 className="section-title"><Building2 size={18} />Building names</h2>
      <p className="hint">Shown on profiles, issues, reports and search. Map labels keep the bundled OpenStreetMap names.</p>
      <div className="toolbar">
        <label>OSM id<input value={anchor} onChange={(e) => setAnchor(e.target.value)} placeholder="way/360991762" pattern="(node|way|relation)/[0-9]+" required /></label>
        <label>Name<input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
        <label>Aliases, comma separated<input value={aliases} onChange={(e) => setAliases(e.target.value)} /></label>
      </div>
      <button type="submit" className="primary" disabled={save.isPending}>Save override</button>
      {save.isSuccess && <p role="status">Saved.</p>}
      {save.error && <p className="problem" role="alert">{userMessage(save.error)}</p>}
      {overrides.length > 0 && (
        <ul className="stack">
          {overrides.map((o) => <li key={o.osmAnchor} className="hint">{o.osmAnchor}: {o.name ?? '(bundled name)'}{o.aliases.length ? ` · ${o.aliases.join(', ')}` : ''}</li>)}
        </ul>
      )}
    </form>
  );
}
