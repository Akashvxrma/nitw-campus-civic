import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  const draftId = useRef(crypto.randomUUID());
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    const point = prefill.anchor && campus.data?.pointOf(prefill.anchor);
    if (point) setForm((f) => (f.point ? f : { ...f, point }));
  }, [campus.data, prefill.anchor]);

  const spot = useMemo(() => (campus.data && form.point ? campus.data.resolve(form.point) : null), [campus.data, form.point]);
  const place = spot?.inside_campus ? [placeName(spot), form.roomLabel.trim()].filter(Boolean).join(' / ') : null;
  const evidence = useEvidence(media, place && spot?.zone_code ? { zone: spot.zone_code, place } : null, step === 2);
  const hasMedia = media.photos.length > 0 || media.video !== null;
  const problem = detailsProblem(form, hasMedia) ?? (evidence || !hasMedia ? null : 'Preparing your photos…');

  async function submit() {
    const userId = draftOwner();
    const { point, category, title, description, severity, isPseudonymous, roomLabel, landmarkNote } = form;
    if (!userId) return setError('Sign in to send this report.');
    if (!point || !category || !spot) return;
    setBusy(true);
    setError(null);
    try {
      // A floor kept from before the pin moved may not exist in the new building.
      const floorLevel = form.floorLevel !== null && form.floorLevel < floorsOf(spot) ? form.floorLevel : null;
      const fields = { point, category, title: title.trim(), description: description.trim(), severity, isPseudonymous, floorLevel, roomLabel, landmarkNote };
      const files = (evidence ?? []).map((e) => e.file);
      setResult(await outbox.submit({ draftId: draftId.current, userId, createdAt: Date.now(), fields, files }));
      setMedia(NO_MEDIA); // the sent or queued copy is the only one that should remain
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The report could not be sent.');
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    draftId.current = crypto.randomUUID();
    setForm(EMPTY_FORM);
    setConfirmed(false);
    setResult(null);
    setStep(0);
  }

  return { campus, step, setStep, media, setMedia, confirmed, setConfirmed, form, set, spot, evidence, hasMedia, problem, busy, error, result, submit, reset };
}
