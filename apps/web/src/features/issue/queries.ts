import type { FlagInput, IssueDetail, ObserveInput, StatusChangeInput, VerifyInput } from '@nitw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api-client';
import { ApiError, toApiError } from '../../lib/errors';
import { useSession } from '../../lib/session';
import { getTurnstileToken } from '../report/outbox/turnstile';

const issueApi = api.api.issues[':publicId'];

/** The viewer block depends on who asks, so the signed-in user is part of the key. */
const issueKey = (publicId: string, userId: string | null) => ['issue', publicId, userId] as const;

export function useIssue(publicId: string) {
  const { user, ready } = useSession();
  return useQuery({
    queryKey: issueKey(publicId, user?.id ?? null),
    enabled: ready,
    queryFn: async (): Promise<IssueDetail> => {
      const res = await issueApi.$get({ param: { publicId } });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    // 4xx (not found, sign-in needed) will not change by retrying.
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    // Signed media links live 15 minutes; refetch before they lapse.
    refetchInterval: 10 * 60_000,
  });
}

/** Every action refreshes this issue and the map feed (counts and statuses changed). */
function useIssueAction<T>(publicId: string, run: (input: T) => Promise<Response>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: T) => {
      const res = await run(input);
      if (!res.ok) throw await toApiError(res);
      return res.json() as Promise<unknown>;
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['issue', publicId] });
      void client.invalidateQueries({ queryKey: ['map-issues'] });
    },
  });
}

export const useObserve = (publicId: string) =>
  useIssueAction<Omit<ObserveInput, 'turnstileToken'>>(publicId, async (json) =>
    issueApi.observe.$post({ param: { publicId }, json: { ...json, turnstileToken: await getTurnstileToken() } }),
  );

export const useVerify = (publicId: string) =>
  useIssueAction<VerifyInput>(publicId, (json) => issueApi.verify.$post({ param: { publicId }, json }));

export const useFlag = (publicId: string) =>
  useIssueAction<FlagInput>(publicId, (json) => issueApi.flag.$post({ param: { publicId }, json }));

export const useStatusChange = (publicId: string) =>
  useIssueAction<StatusChangeInput>(publicId, (json) => issueApi.status.$patch({ param: { publicId }, json }));
