import { CATEGORIES, DETAILS_MAX, OTHER_DETAILS_MIN, PHOTO_OPTIONAL_CATEGORIES, SEVERITIES, TITLE_MAX } from '@nitw/shared';
import { CATEGORY_LABELS } from '../map/labels';
import { EmergencyBanner } from './EmergencyBanner';
import type { Form } from './form';

type Props = { form: Form; hasMedia: boolean; set: (patch: Partial<Form>) => void };

export function DetailsStep({ form, hasMedia, set }: Props) {
  return (
    <>
      <fieldset>
        <legend>What is wrong?</legend>
        <div className="choice-grid">
          {CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              aria-pressed={form.category === category}
              disabled={!hasMedia && !PHOTO_OPTIONAL_CATEGORIES.includes(category)}
              onClick={() => set({ category })}
            >
              {CATEGORY_LABELS[category]}
            </button>
          ))}
        </div>
        {!hasMedia && <p className="hint">Without a photo you can report Wi-Fi and classroom or lab faults.</p>}
      </fieldset>
      {form.category === 'SAFETY_HAZARD' && <EmergencyBanner />}
      <label>
        Title
        <input value={form.title} maxLength={TITLE_MAX} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label>
        {form.category === 'OTHER' ? `Details (at least ${OTHER_DETAILS_MIN} characters)` : 'Details (optional)'}
        <textarea rows={4} value={form.description} maxLength={DETAILS_MAX} onChange={(e) => set({ description: e.target.value })} />
      </label>
      <fieldset>
        <legend>How urgent?</legend>
        <div className="segmented">
          {SEVERITIES.map((severity) => (
            <button key={severity} type="button" aria-pressed={form.severity === severity} onClick={() => set({ severity })}>
              {severity[0]!.toUpperCase() + severity.slice(1)}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={form.isPseudonymous} onChange={(e) => set({ isPseudonymous: e.target.checked })} />
        Hide my name publicly & from Block Wardens
      </label>
    </>
  );
}
