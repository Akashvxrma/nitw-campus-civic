// FR-11 on /report: look for the same fault nearby before filing, and offer to corroborate instead.
import { isVideoType, type Category, type DuplicateCandidate } from '@nitw/shared';
import type { Position } from '@nitw/shared/spatial';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api-client';
import { toApiError } from '../../lib/errors';
import { watch } from '../../lib/watchlist';
import type { Evidence } from './evidence';
import { uploadFile } from './outbox/send';
import { getTurnstileToken } from './outbox/turnstile';

type Where = { point: Position | null; category: Category | null; floorLevel: number | null };

export function useDuplicates({ point, category, floorLevel }: Where) {
  return useQuery({
    queryKey: ['duplicates', point, category, floorLevel],
    enabled: !!point && !!category && navigator.onLine,
    queryFn: async (): Promise<DuplicateCandidate[]> => {
      const query = {
        lng: String(point![0]),
        lat: String(point![1]),
        category: category!,
        ...(floorLevel !== null ? { floor: floorLevel } : {}),
      };
      const res = await api.api.issues.duplicates.$get({ query });
      if (!res.ok) throw await toApiError(res);
      return (await res.json()).candidates;
    },
    staleTime: 60_000,
    // A failed check must never block a report: treat it as "no duplicates".
    retry: false,
  });
}

type Observation = { note: string; severity: 'low' | 'medium' | 'high'; isPseudonymous: boolean; evidence: Evidence[] | null };

/** "Add my observation": the first photo (as OBSERVATION evidence) and the details become a corroboration. */
export async function addObservation(publicId: string, { note, severity, isPseudonymous, evidence }: Observation) {
  const photo = evidence?.find((e) => !isVideoType(e.file.type));
  const media = photo ? [{ storageKey: await uploadFile(photo.file, 0, 'OBSERVATION'), width: photo.file.width, height: photo.file.height }] : [];
  const res = await api.api.issues[':publicId'].observe.$post({
    param: { publicId },
    json: { note: note.slice(0, 500), severityVote: severity, isPseudonymous, media, turnstileToken: await getTurnstileToken() },
  });
  if (!res.ok) throw await toApiError(res);
  // The duplicate's own title is not to hand; the note or the ID identifies it.
  if (isPseudonymous) watch({ publicId, title: note.slice(0, 80) || publicId, kind: 'observed' });
}
