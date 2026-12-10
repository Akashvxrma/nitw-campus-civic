import { isVideoType } from '@nitw/shared';
import type { Evidence } from './evidence';

export function Preview({ evidence, hasMedia }: { evidence: Evidence[] | null; hasMedia: boolean }) {
  if (!hasMedia) return <p className="hint">No photo attached.</p>;
  if (!evidence) return <p role="status">Preparing the preview…</p>;
  return (
    <section aria-label="What will be uploaded" className="prints">
      <h3>This is what gets uploaded</h3>
      {evidence.map((e, i) =>
        isVideoType(e.file.type) ? (
          <video key={e.url} src={e.url} controls playsInline />
        ) : (
          <img key={e.url} src={e.url} alt={`Redacted photo ${i + 1} with its time and place stamp`} />
        ),
      )}
    </section>
  );
}
