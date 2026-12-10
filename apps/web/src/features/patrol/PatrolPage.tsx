import { PATROL, PATROL_PAUSE_MESSAGES } from '@nitw/shared/spatial';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Flag, Footprints, Pause, Play, Square, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useSession } from '../../lib/session';
import '../../styles/patrol.css';
import '../../styles/report.css';
import { loadReportCampus } from '../report/location/campus-resolver';
import { ReviewCard } from './ReviewCard';
import { usePatrol } from './usePatrol';

function Patrol({ userId }: { userId: string }) {
  const campus = useQuery({ queryKey: ['campus', 'report'], queryFn: loadReportCampus, staleTime: Infinity, networkMode: 'always' });
  const p = usePatrol(userId, campus.data);
  const [openId, setOpenId] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  return (
    <div className="report patrol">
      <header>
        <h2 className="patrol-title"><Footprints size={26} />Walk or cycle patrol</h2>
        <p className="hint">Outdoor roads and grounds only. Nothing uploads until you approve it afterwards.</p>
      </header>
      {campus.isError && <p className="problem" role="alert">The campus map data could not load. Reload the page.</p>}
      {p.walking ? (
        <>
          <p className="patrol-state" data-live={p.live} role="status">
            {p.live ? <Footprints size={24} /> : <Pause size={24} />}
            {p.live ? 'Patrolling outdoors' : p.gps.fix ? PATROL_PAUSE_MESSAGES[p.gps.blocked ?? 'weak_gps'] : 'Patrol paused: waiting for a GPS fix'}
          </p>
          <video ref={p.camera.video} className="patrol-view" muted playsInline hidden={!p.live} aria-label="Camera view" />
          {p.camera.error && <p className="problem" role="alert">{p.camera.error}</p>}
          <dl className="patrol-hud">
            <div><dt>km/h</dt><dd>{p.live ? p.gps.kmh.toFixed(1) : '–'}</dd></div>
            <div><dt>GPS ± m</dt><dd>{p.gps.fix ? Math.round(p.gps.fix.accuracyM) : '–'}</dd></div>
            <div><dt>Drafts</dt><dd>{p.inPatrol}/{PATROL.maxCandidates}</dd></div>
          </dl>
          {p.live && p.note && <p className="hint" role="status">{p.note}</p>}
          <button type="button" className="primary patrol-mark" disabled={!p.live} onClick={() => void p.mark()}><Flag size={24} />Mark problem here</button>
          <button type="button" onClick={p.stop}><Square size={16} />Finish patrol</button>
        </>
      ) : (
        <button type="button" className="primary patrol-mark" disabled={!campus.data} onClick={p.start}><Play size={22} />Start patrol</button>
      )}

      <section aria-labelledby="queue-heading" className="patrol-queue">
        <h2 id="queue-heading">Draft review queue ({p.candidates.length})</h2>
        {done && <p role="status">{done}</p>}
        {!p.candidates.length && <p className="patrol-empty">Nothing to review. Drafts stay on this device for up to two days and are erased on sign-out.</p>}
        {p.walking && p.candidates.length > 0 && <p className="hint">Finish the patrol to review them.</p>}
        <ul>
          {!p.walking && p.candidates.map((c, i) => (
            <li key={c.id}>
              <div className="actions">
                <button type="button" aria-expanded={openId === c.id} onClick={() => setOpenId(openId === c.id ? null : c.id)}>
                  Draft {i + 1} · {new Date(c.at).toLocaleTimeString('en-IN')}
                </button>
                <button type="button" className="ghost" onClick={() => void p.discard(c.id)}><Trash2 size={16} />Discard</button>
              </div>
              {openId === c.id && campus.data && (
                <ReviewCard candidate={c} campus={campus.data} onDone={(message) => { setDone(message); setOpenId(null); void p.discard(c.id); }} />
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** FR-19: staff only. The API enforces the same rule on every patrol submission. */
export function PatrolPage() {
  const { user, ready } = useSession();
  if (!ready) return <p className="page-state" role="status">Loading…</p>;
  if (!user || (user.role !== 'RESOLVER' && user.role !== 'MODERATOR_ADMIN')) {
    return (
      <div className="page-state">
        <p>Patrol mode is for maintenance staff and moderators.</p>
        {!user && <Link to="/auth" search={{ redirect: '/patrol' }}>Sign in</Link>}
      </div>
    );
  }
  return <Patrol userId={user.id} />;
}
