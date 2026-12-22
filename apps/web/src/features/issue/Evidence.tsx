import { isVideoType, type EvidenceItem } from '@nitw/shared';
import { ChevronsLeftRight } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { apiBaseUrl } from '../../lib/api-client';

const href = (url: string) => new URL(url, apiBaseUrl).href;
const PHASE_LABEL = { BEFORE: 'Before', OBSERVATION: 'Witness', AFTER: 'After' } as const;

/** FR-15: once an AFTER photo exists, BEFORE and AFTER share one frame with a draggable divider. */
function CompareSlider({ before, after }: { before: EvidenceItem; after: EvidenceItem }) {
  const [split, setSplit] = useState(50);
  const ratio = before.width && before.height ? `${before.width} / ${before.height}` : '4 / 3';
  return (
    <figure className="compare" style={{ '--split': `${split}%`, aspectRatio: ratio } as CSSProperties}>
      <img src={href(after.url)} alt="After the fix" />
      <img src={href(before.url)} alt="Before, as reported" className="compare-before" />
      <span className="compare-tag" data-side="before">BEFORE</span>
      <span className="compare-tag" data-side="after">AFTER</span>
      <span className="compare-handle" aria-hidden="true"><ChevronsLeftRight size={22} /></span>
      <input
        type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Slide to compare before and after" aria-valuetext={`${split}% before`}
      />
    </figure>
  );
}

function Media({ item }: { item: EvidenceItem }) {
  const label = `${PHASE_LABEL[item.phase]} evidence`;
  return (
    <figure className="print" data-phase={item.phase}>
      {isVideoType(item.mediaType) ? (
        // preload=metadata keeps phones from pulling the whole clip; playback uses byte ranges.
        <video src={href(item.url)} controls playsInline preload="metadata" aria-label={label} />
      ) : (
        <img src={href(item.url)} alt={label} loading="lazy" width={item.width ?? undefined} height={item.height ?? undefined} />
      )}
      <figcaption>{PHASE_LABEL[item.phase].toUpperCase()}</figcaption>
    </figure>
  );
}

export function EvidencePanel({ evidence, hidden = false }: { evidence: EvidenceItem[]; hidden?: boolean }) {
  const [revealed, setRevealed] = useState(false);
  const photo = (phase: EvidenceItem['phase']) => evidence.find((e) => e.phase === phase && !isVideoType(e.mediaType));
  const before = photo('BEFORE');
  const after = [...evidence].reverse().find((e) => e.phase === 'AFTER' && !isVideoType(e.mediaType));
  const rest = evidence.filter((e) => !(before && after && (e === before || e === after)));
  if (!evidence.length) return <p className="empty evidence-empty">No photo was attached to this report.</p>;
  // FR-27: nothing is fetched until the viewer chooses to look.
  if (hidden && !revealed) {
    return (
      <section className="empty evidence-empty" aria-label="Evidence">
        <p>Flagged by the community and awaiting a moderator. The attachments may be offensive or show a private space.</p>
        <button type="button" onClick={() => setRevealed(true)}>Show anyway</button>
      </section>
    );
  }
  return (
    <section className="evidence" aria-label="Evidence">
      {before && after && <CompareSlider before={before} after={after} />}
      {rest.length > 0 && <div className={before && after ? 'prints-row' : 'prints-lead'}>{rest.map((e) => <Media key={e.url} item={e} />)}</div>}
    </section>
  );
}
