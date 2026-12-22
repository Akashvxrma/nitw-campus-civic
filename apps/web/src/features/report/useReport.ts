import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { userMessage } from '../../lib/errors';
import { randomId } from '../../lib/id';
import { addObservation, useDuplicates } from './duplicates';
import { useEvidence } from './evidence';
import { detailsProblem, EMPTY_FORM, floorsOf, placeName, type Form } from './form';
import { loadReportCampus } from './location/campus-resolver';
import { NO_MEDIA, type Media } from './media/capture';
import { draftOwner, outbox } from './outbox';
import type { Submitted } from './outbox/outbox';
import type { ReportSearch } from './search';

export function useReport(prefill: ReportSearch) {
  const campus = useQuery({ queryKey: ['campus', 'report'], queryFn: loadReportCampus, staleTime: Infinity, networkMode: 'always' });
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [media, setMedia] = useState<Media>(NO_MEDIA);
  const [confirmed, setConfirmed] = useState(false);
  const [form, setForm] = useState<Form>({ ...EMPTY_FORM, floorLevel: prefill.floor ?? null, roomLabel: prefill.room ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Submitted | null>(null);
  // Stable until a send succeeds, so retries are recognised as the same report.
  const draftId = useRef(randomId());
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    const point = prefill.anchor && campus.data?.pointOf(prefill.anchor);
    if (point) setForm((f) => (f.point ? f : { ...f, point }));
  }, [campus.data, prefill.anchor]);

  const spot = useMemo(() => (campus.data && form.point ? campus.data.resolve(form.point) : null), [campus.data, form.point]);
  const place = spot?.inside_campus ? [placeName(spot), form.roomLabel.trim()].filter(Boolean).join(' / ') : null;
  const evidence = useEvidence(media, place && spot?.zone_code ? { zone: spot.zone_code, place } : null, step === 2);
  const hasMedia = media.photos.length > 0 || media.video !== null;

  // FR-11: a likely duplicate must be answered (observe, or "separate issue") before a new report is filed.
  const navigate = useNavigate();
  const dupes = useDuplicates({ point: form.point, category: form.category, floorLevel: form.floorLevel });
  const dupeKey = `${form.point?.join()}|${form.category}|${form.floorLevel}`;
  const [separateFor, setSeparateFor] = useState<string | null>(null);
  const [observing, setObserving] = useState<string | null>(null);
  const candidates = step === 2 && separateFor !== dupeKey ? (dupes.data ?? []) : [];
  const problem =
    detailsProblem(form, hasMedia) ??
    (evidence || !hasMedia ? null : 'Preparing your photos…') ??
    (candidates.length ? 'Check the similar reports above: add your observation, or confirm this is a separate issue.' : null);

  async function observe(publicId: string) {
    setObserving(publicId);
    setError(null);
    try {
      await addObservation(publicId, { note: form.description.trim(), severity: form.severity, isPseudonymous: form.isPseudonymous, evidence });
      setMedia(NO_MEDIA);
      void navigate({ to: '/i/$issueId', params: { issueId: publicId } });
    } catch (err) {
      setError(userMessage(err));
    } finally {
      setObserving(null);
    }
  }

  async function submit() {
    const userId = draftOwner();
    const { point, category, title, description, severity, isPseudonymous, roomLabel, landmarkNote, aiAnalysisId } = form;
    if (!userId) return setError('Sign in to send this report.');
    if (!point || !category || !spot) return;
    setBusy(true);
    setError(null);
    try {
      // A floor kept from before the pin moved may not exist in the new building.
      const floorLevel = form.floorLevel !== null && form.floorLevel < floorsOf(spot) ? form.floorLevel : null;
      const fields = { point, category, title: title.trim(), description: description.trim(), severity, isPseudonymous, floorLevel, roomLabel, landmarkNote, ...(aiAnalysisId ? { aiAnalysisId } : {}) };
      const files = (evidence ?? []).map((e) => e.file);
      setResult(await outbox.submit({ draftId: draftId.current, userId, createdAt: Date.now(), fields, files }));
      setMedia(NO_MEDIA); // the sent or queued copy is the only one that should remain
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The report could not be sent.');
    } finally {
      setBusy(false);
    }
  }

  /** A suggestion describes particular pictures; changing them detaches it. */
  function changeMedia(next: Media) {
    setMedia(next);
    set({ aiAnalysisId: null });
  }

  function reset() {
    draftId.current = randomId();
    setForm(EMPTY_FORM);
    setConfirmed(false);
    setResult(null);
    setStep(0);
  }

  return {
    campus, step, setStep, media, setMedia: changeMedia, confirmed, setConfirmed, form, set, spot, evidence, hasMedia, problem, busy, error, result, submit, reset,
    duplicates: { candidates, observing, observe, separate: () => setSeparateFor(dupeKey) },
  };
}
