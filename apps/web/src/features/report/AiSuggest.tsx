// FR-17: opt-in. It fills the same pickers the reporter uses, which stay editable; nothing is sent as a report.
import { useState } from 'react';
import { CATEGORY_LABELS } from '../map/labels';
import { suggestFor, type Outcome, type Suggested } from './ai/assist';
import type { Form } from './form';
import type { Media } from './media/capture';

type Props = { media: Media; title: string; set: (patch: Partial<Form>) => void };

const pct = (v: number) => `${v / 10}%`;

function Result({ result }: { result: Suggested }) {
  const { suggestion, level, previews, model } = result;
  const frame = suggestion.boxes[0]?.frame ?? 0;
  return (
    <div className="ai-result" role="status">
      <p>
        <span className="ai-badge" data-level={level}>
          {level === 'high' ? 'High confidence' : 'Please review'} · {Math.round(suggestion.confidence * 100)}%
        </span>{' '}
        {CATEGORY_LABELS[suggestion.category]}, {suggestion.severity} urgency
      </p>
      {previews[frame] && (
        <div className="ai-frame">
          <img src={previews[frame]} alt="The photo that was analysed" />
          {suggestion.boxes.filter((b) => b.frame === frame).map((b, i) => {
            const [top, left, bottom, right] = b.box_2d;
            return <span key={i} className="ai-box" aria-hidden="true" style={{ top: pct(top), left: pct(left), width: pct(right - left), height: pct(bottom - top) }} />;
          })}
        </div>
      )}
      <p className="hint">
        {model === 'stub-v1' ? 'Demo mode: this is a fixed sample, not an analysis of your photo. ' : ''}
        Check the choices below and change anything that is wrong.
      </p>
    </div>
  );
}

export function AiSuggest({ media, title, set }: Props) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function ask() {
    setBusy(true);
    const next = await suggestFor(media);
    setBusy(false);
    setOutcome(next);
    if (next.kind !== 'suggestion') return;
    const { analysisId, suggestion } = next.result;
    set({ category: suggestion.category, severity: suggestion.severity, aiAnalysisId: analysisId, ...(title.trim() ? {} : { title: suggestion.title }) });
  }

  if (!navigator.onLine || outcome?.kind === 'silent') return null;
  if (outcome?.kind === 'suggestion') return <Result result={outcome.result} />;
  return (
    <div className="ai-assist">
      <button type="button" disabled={busy} onClick={() => void ask()}>
        {busy ? 'Looking at your photo…' : 'AI Suggest Category & Severity'}
      </button>
      {outcome?.kind === 'note' ? <p className="hint" role="status">{outcome.text}</p> : <p className="hint">Optional. Sends a small copy of your blurred photo for analysis.</p>}
    </div>
  );
}
