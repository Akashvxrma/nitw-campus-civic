import type { MyReports, NotificationFrequency, NotificationList } from '@nitw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api-client';
import { toApiError } from '../../lib/errors';
import { useSession } from '../../lib/session';

/** Also drives the unread badge in the shell, so it polls. */
export function useInbox() {
  const { user } = useSession();
  return useQuery({
    queryKey: ['notifications', user?.id ?? null],
    enabled: !!user,
    queryFn: async (): Promise<NotificationList> => {
      const res = await api.api.notifications.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    refetchInterval: 60_000,
  });
}

export function useMyReports() {
  const { user } = useSession();
  return useQuery({
    queryKey: ['my-reports', user?.id ?? null],
    enabled: !!user,
    queryFn: async (): Promise<MyReports> => {
      const res = await api.api['my-reports'].$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
  });
}

function useInboxAction<T>(run: (input: T) => Promise<Response>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: T) => {
      const res = await run(input);
      if (!res.ok) throw await toApiError(res);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export const useMarkRead = () => useInboxAction<string>((id) => api.api.notifications[':id'].read.$patch({ param: { id } }));
export const useSetFrequency = () =>
  useInboxAction<NotificationFrequency>((frequency) => api.api.notifications.preferences.$patch({ json: { frequency } }));
