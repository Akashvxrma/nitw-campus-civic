// Post-walk review: faces are blurred, the patroller edits and approves, and only then does anything leave
// the device, through the same duplicate check and outbox as /report.
import { CATEGORIES, SEVERITIES, TITLE_MAX, LANDMARK_MAX, type Category, type Severity } from '@nitw/shared';
import { Send } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { userMessage } from '../../lib/errors';
import { CATEGORY_LABELS } from '../map/labels';
import { BlurCanvas } from '../report/BlurCanvas';
import { DuplicateBanner } from '../report/DuplicateBanner';
import { addObservation, useDuplicates } from '../report/duplicates';
import { useEvidence } from '../report/evidence';
import { detailsProblem, EMPTY_FORM, isUnnamed, locationProblem, placeName, type Form } from '../report/form';
import type { ReportCampus } from '../report/location/campus-resolver';
import { NO_MEDIA, toPhoto, type Media } from '../report/media/capture';
import { outbox } from '../report/outbox';
import type { Candidate } from './buffer';

type Props = { candidate: Candidate; campus: ReportCampus; onDone: (message: string) => void };

export function ReviewCard({ candidate, campus, onDone }: Props) {
  const [media, setMedia] = useState<Media>(NO_MEDIA);
  const [form, setForm] = useState<Form>({ ...EMPTY_FORM, point: candidate.point });
  const [confirmed, setConfirmed] = useState(false);
  const [separate, setSeparate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    void toPhoto(new Blob([candidate.data], { type: 'image/jpeg' }))
      .then((photo) => setMedia({ photos: [{ ...photo, takenAt: new Date(candidate.at) }], video: null }))
      .catch((err: unknown) => setError(userMessage(err)));
  }, [candidate]);

  const spot = useMemo(() => campus.resolve(candidate.point), [campus, candidate.point]);
  const evidence = useEvidence(media, spot.zone_code ? { zone: spot.zone_code, place: placeName(spot) } : null, confirmed);
  const dupes = useDuplicates({ point: candidate.point, category: form.category, floorLevel: null });
  const matches = separate ? [] : (dupes.data ?? []);
  const problem = locationProblem(form, spot) ?? detailsProblem(form, true) ?? (confirmed ? null : 'Check the photo, then tick the box.') ?? (matches.length ? 'Check the similar reports above.' : null);

  async function act(work: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      onDone(await work());
    } catch (err) {
      setError(userMessage(err));
      setBusy(false);
    }
  }

  const send = () =>
    act(async () => {
      const { category, title, description, severity, landmarkNote } = form;
      const fields = { point: candidate.point, category: category!, title: title.trim(), description: description.trim(), severity, isPseudonymous: false,
        floorLevel: null, roomLabel: '', landmarkNote, patrol: { patrolId: candidate.patrolId } };
      const sent = await outbox.submit({ draftId: candidate.id, userId: candidate.ownerId, createdAt: Date.now(), fields, files: evidence!.map((e) => e.file) });
      return sent.status === 'sent' ? `Filed as ${sent.issue.publicId}.` : 'Saved offline. It will send when you reconnect.';
    });

  return (
    <form className="report-card" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <p className="hint">{placeName(spot)} · {new Date(candidate.at).toLocaleTimeString('en-IN')}</p>
      {media.photos[0] ? (
        // Touching the photo withdraws the tick, so the upload bytes are rendered again from the new blur.
        <div onPointerDown={() => setConfirmed(false)}>
          <BlurCanvas source={media.photos[0].canvas} label="Patrol photo" />
        </div>
      ) : (
        <p role="status">Blurring faces…</p>
      )}
      <label>What is wrong?
        <select value={form.category ?? ''} onChange={(e) => set({ category: (e.target.value || null) as Category | null })}>
          <option value="">Choose a category</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
        </select>
      </label>
      <label>Title<input value={form.title} maxLength={TITLE_MAX} onChange={(e) => set({ title: e.target.value })} /></label>
      <label>Details (optional)<textarea rows={2} value={form.description} onChange={(e) => set({ description: e.target.value })} /></label>
      {isUnnamed(spot) && <label>Landmark<input value={form.landmarkNote} maxLength={LANDMARK_MAX} onChange={(e) => set({ landmarkNote: e.target.value })} /></label>}
      <div className="segmented" role="group" aria-label="Urgency">
        {SEVERITIES.map((s: Severity) => <button key={s} type="button" aria-pressed={form.severity === s} onClick={() => set({ severity: s })}>{s}</button>)}
      </div>
      <label className="check">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        I checked: no faces, number plates or ID cards are readable
      </label>
      {matches.length > 0 && (
        <DuplicateBanner candidates={matches} busy={busy ? 'busy' : null} onSeparate={() => setSeparate(true)}
          onObserve={(id) => void act(async () => {
            await addObservation(id, { note: form.description.trim(), severity: form.severity, isPseudonymous: false, evidence });
            return `Added your observation to ${id}.`;
          })} />
      )}
      {(error ?? problem) && <p className={error ? 'problem' : 'hint'} role="status">{error ?? problem}</p>}
      <button type="submit" className="primary" disabled={busy || problem !== null || !evidence}><Send size={18} />{busy ? 'Sending…' : 'Approve and send'}</button>
    </form>
  );
}
