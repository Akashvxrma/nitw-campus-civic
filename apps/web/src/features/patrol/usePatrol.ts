// FR-19 walk loop: one frame a second into the rolling buffer, a candidate every 15 m of walking or cycling.
import { frameProblem } from '@nitw/shared';
import { candidateBlock, dueForSample, PATROL, type Position } from '@nitw/shared/spatial';
import { useCallback, useEffect, useRef, useState } from 'react';
import { randomId } from '../../lib/id';
import type { ReportCampus } from '../report/location/campus-resolver';
import { scaled, statsOf } from '../report/media/gate';
import { clearFrames, framesSince, listCandidates, pushFrame, removeCandidate, saveCandidate, type Candidate, type Frame } from './buffer';
import { useGeofence, useRearCamera } from './capture';

const MARK_LOOKBACK_MS = 10_000;
const QUALITY_HINTS = { dark: 'Too dark to keep this view.', bright: 'Too bright to keep this view.', blurry: 'Blurry: hold the phone steady.' };

async function grab(video: HTMLVideoElement | null): Promise<{ data: ArrayBuffer; sharpness: number } | string | null> {
  if (!video?.videoWidth) return null;
  const full = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
  full.getContext('2d')?.drawImage(video, 0, 0);
  const stats = statsOf(full);
  const problem = frameProblem(stats);
  if (problem) return QUALITY_HINTS[problem];
  const blob = await new Promise<Blob | null>((resolve) => scaled(full, 1280).toBlob(resolve, 'image/jpeg', 0.85));
  return blob ? { data: await blob.arrayBuffer(), sharpness: stats.sharpness } : null;
}

export function usePatrol(ownerId: string, campus: ReportCampus | undefined) {
  const [walking, setWalking] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const gps = useGeofence(walking, campus?.fence ?? null);
  const live = walking && gps.blocked === null;
  const camera = useRearCamera(live);
  const patrol = useRef({ id: randomId(), lastSample: null as Position | null });
  const latest = useRef({ gps, candidates });
  useEffect(() => {
    latest.current = { gps, candidates };
  });

  const reload = useCallback(() => listCandidates(ownerId).then(setCandidates), [ownerId]);
  useEffect(() => void reload(), [reload]);

  const keep = useCallback(
    async (frame: Frame) => {
      const mine = latest.current.candidates.filter((c) => c.patrolId === patrol.current.id);
      const blocked = candidateBlock(mine.map((c) => c.point), frame.point);
      if (blocked) return blocked;
      const candidate = { id: randomId(), ownerId, patrolId: patrol.current.id, at: frame.at, point: frame.point, data: frame.data };
      latest.current.candidates = [...latest.current.candidates, candidate]; // counted at once, before the reload
      await saveCandidate(candidate);
      await reload();
      return null;
    },
    [ownerId, reload],
  );

  useEffect(() => {
    if (!live) return;
    let busy = false;
    const timer = setInterval(() => {
      const { fix, kmh, blocked } = latest.current.gps;
      if (busy || !fix || blocked || document.hidden) return;
      busy = true;
      void grab(camera.video.current)
        .then(async (shot) => {
          if (typeof shot === 'string') return setNote(shot);
          if (!shot || latest.current.gps.blocked) return;
          setNote(null);
          const frame = { ...shot, at: Date.now(), point: fix.point };
          await pushFrame(frame);
          if (!dueForSample(patrol.current.lastSample, fix, kmh)) return;
          patrol.current.lastSample = fix.point;
          await keep(frame);
        })
        .finally(() => (busy = false));
    }, 1000);
    // Pausing (indoors, weak GPS, stop) throws away the rolling buffer: it may hold the doorway.
    return () => {
      clearInterval(timer);
      void clearFrames();
    };
  }, [live, camera.video, keep]);

  /** Saves the sharpest view from the last few seconds, for something just walked past. */
  async function mark() {
    const [best] = (await framesSince(Date.now() - MARK_LOOKBACK_MS)).sort((a, b) => b.sharpness - a.sharpness);
    if (!best) return setNote('No clear frame yet. Hold steady for a moment.');
    const blocked = await keep(best);
    setNote(blocked === 'full' ? `This patrol already has ${PATROL.maxCandidates} drafts.` : blocked === 'duplicate' ? `Already marked within ${PATROL.dedupeM} m.` : 'Marked for review.');
  }

  function start() {
    patrol.current = { id: randomId(), lastSample: null };
    setNote(null);
    setWalking(true);
  }

  return {
    walking, start, stop: () => setWalking(false), gps, live, camera, note, mark, candidates,
    inPatrol: candidates.filter((c) => c.patrolId === patrol.current.id).length,
    discard: (id: string) => removeCandidate(id).then(reload),
  };
}
