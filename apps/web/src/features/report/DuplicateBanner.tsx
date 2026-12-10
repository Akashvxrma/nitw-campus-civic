import type { DuplicateCandidate } from '@nitw/shared';
import { apiBaseUrl } from '../../lib/api-client';
import { floorName } from '../map/labels';

type Props = {
  candidates: DuplicateCandidate[];
  busy: string | null;
  onObserve: (publicId: string) => void;
  onSeparate: () => void;
};

const age = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const daysAgo = (t: number) => age.format(-Math.round((Date.now() - t) / 86_400_000), 'day');

function match(c: DuplicateCandidate) {
  if (c.distanceM !== null) return `${c.distanceM} m away`;
  if (c.floorMatch === 'same_floor' && c.floorLevel !== null) return `Same floor (${floorName(c.floorLevel)})`;
  return 'Same building, floor not given';
}

/** FR-11: up to 3 likely duplicates. Filing still needs an explicit "separate issue" choice. */
export function DuplicateBanner({ candidates, busy, onObserve, onSeparate }: Props) {
  return (
    <section className="dupes" aria-labelledby="dupes-title" role="region">
      <h3 id="dupes-title">Already reported nearby?</h3>
      <p className="hint">Adding your observation pushes an existing report up the queue faster than a new one.</p>
      <ul>
        {candidates.map((c) => (
          <li key={c.publicId}>
            {c.thumbnailUrl ? <img src={new URL(c.thumbnailUrl, apiBaseUrl).href} alt="" width={64} height={64} /> : <span className="dupe-blank" aria-hidden="true">?</span>}
            <div>
              <strong>{c.title}</strong>
              <span className="hint">
                {match(c)} · {c.status} · reported {daysAgo(c.createdAt)} · {c.observationCount} saw it
              </span>
              <div className="dupe-actions">
                {/* A new tab keeps this draft intact. */}
                <a className="button" href={`/i/${c.publicId}`} target="_blank" rel="noopener">View existing</a>
                <button type="button" className="primary" disabled={busy !== null || c.status === 'Resolved'} onClick={() => onObserve(c.publicId)}>
                  {busy === c.publicId ? 'Adding…' : 'Add my observation'}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onSeparate}>This is a separate issue</button>
    </section>
  );
}
