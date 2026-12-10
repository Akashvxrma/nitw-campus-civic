// The three expanding forms of a triage card. The API re-checks every rule.
import {
  CATEGORIES, MAX_PHOTOS, NOTE_PROOF_CATEGORIES, PUBLIC_ID_ZONE_CODES, RESOLUTION_NOTE_MIN, SLA, TRANSFER_NOTE_MIN,
  type Category, type PublicIdZoneCode, type TriageItem,
} from '@nitw/shared';
import { useState, type FormEvent } from 'react';
import { userMessage } from '../../lib/errors';
import { uploadAfter } from '../issue/upload-after';
import { CATEGORY_LABELS } from '../map/labels';
import type { Action } from './queries';

export type Run = (action: Action) => Promise<void>;
type Props = { item: TriageItem; run: Run };

function useSubmit(work: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    work().catch((error: unknown) => setProblem(userMessage(error))).finally(() => setBusy(false));
  };
  return { busy, onSubmit, alert: problem && <p className="problem" role="alert">{problem}</p> };
}

const today = () => new Date().toLocaleDateString('en-CA');

export function PartsForm({ item, run }: Props) {
  const [date, setDate] = useState('');
  const [ref, setRef] = useState(item.externalTicketRef ?? '');
  const [note, setNote] = useState('');
  const { busy, onSubmit, alert } = useSubmit(() =>
    run({
      kind: 'ticket', publicId: item.publicId,
      input: {
        ...(ref.trim() && ref.trim() !== item.externalTicketRef ? { externalTicketRef: ref.trim() } : {}),
        ...(date ? { waitingParts: { eta: new Date(`${date}T23:59:00`).getTime(), note: note.trim() } } : {}),
      },
    }),
  );
  return (
    <form className="triage-form" onSubmit={onSubmit}>
      <label>Estate / CISC ticket number<input value={ref} maxLength={60} onChange={(e) => setRef(e.target.value)} /></label>
      <label>Parts expected on<input type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      {date && <label>What are you waiting for?<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>}
      <p className="hint">A parts date moves this to Under review and pauses the deadline, at most {SLA.pauseCapDays} days in total.</p>
      {alert}
      <button type="submit" className="primary" disabled={busy || (!date && (!ref.trim() || ref.trim() === item.externalTicketRef))}>Save</button>
    </form>
  );
}

export function ReassignForm({ item, run }: Props) {
  const [zoneCode, setZone] = useState<PublicIdZoneCode>(item.zoneCode);
  const [category, setCategory] = useState<Category>(item.category);
  const [note, setNote] = useState('');
  const { busy, onSubmit, alert } = useSubmit(() => run({ kind: 'reassign', publicId: item.publicId, input: { zoneCode, category, note: note.trim() } }));
  const same = zoneCode === item.zoneCode && category === item.category;
  return (
    <form className="triage-form" onSubmit={onSubmit}>
      <label>Correct zone
        <select value={zoneCode} onChange={(e) => setZone(e.target.value as PublicIdZoneCode)}>
          {PUBLIC_ID_ZONE_CODES.map((z) => <option key={z}>{z}</option>)}
        </select>
      </label>
      <label>Correct department
        <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
        </select>
      </label>
      <label>Why<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
      {alert}
      <button type="submit" className="primary" disabled={busy || same || note.trim().length < TRANSFER_NOTE_MIN}>Transfer</button>
    </form>
  );
}

export function ResolveForm({ item, run }: Props) {
  const [photos, setPhotos] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const open = item.status === 'Open';
  const noteProof = NOTE_PROOF_CATEGORIES.includes(item.category);
  const noted = note.trim().length >= RESOLUTION_NOTE_MIN;
  const { busy, onSubmit, alert } = useSubmit(async () => {
    const afterMedia = await uploadAfter(photos);
    await run({ kind: 'status', publicId: item.publicId, input: { to: 'Resolved', note: note.trim(), instantFix: open, afterMedia, emergencyOverride: false } });
  });
  return (
    <form className="triage-form" onSubmit={onSubmit}>
      <label>AFTER photo{noteProof ? ' (or a note)' : ' (required)'}
        <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])].slice(0, MAX_PHOTOS))} />
      </label>
      <label>Note{open ? ` (instant fix: at least ${RESOLUTION_NOTE_MIN} characters)` : ''}
        <input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      </label>
      {alert}
      <button type="submit" className="primary" disabled={busy || (open && !noted) || (!photos.length && !(noteProof && noted))}>
        {busy ? 'Sending…' : 'Mark resolved'}
      </button>
    </form>
  );
}
