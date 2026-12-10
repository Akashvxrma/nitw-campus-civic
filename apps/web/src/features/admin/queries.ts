import type { ContactPatchInput, MergeInput, MergeResult, ModerateInput, ModerationQueue, SpatialOverrideInput, SpatialStatus, StatusChangeInput } from '@nitw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api-client';
import { unwrap } from '../../lib/errors';

export const useModerationQueue = () =>
  useQuery({ queryKey: ['moderation'], queryFn: () => unwrap<ModerationQueue>(api.api.admin.moderation.$get()), refetchInterval: 60_000 });

export const useSpatialStatus = () => useQuery({ queryKey: ['spatial-status'], queryFn: () => unwrap<SpatialStatus>(api.api.admin.spatial.status.$get()) });

/** An admin write changes what the public pages show, so all of it is refetched (bundled map data is not). */
function useAdminAction<In, Out>(run: (input: In) => Promise<Out>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () => client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'campus' }),
  });
}

export const useModerate = (publicId: string) =>
  useAdminAction((json: ModerateInput) => unwrap(api.api.admin.issues[':publicId'].moderate.$post({ param: { publicId }, json })));

export const useMerge = () => useAdminAction((json: MergeInput) => unwrap<MergeResult>(api.api.admin.issues.merge.$post({ json })));

export const useApproveOverride = (publicId: string) =>
  useAdminAction((json: StatusChangeInput) => unwrap(api.api.issues[':publicId'].status.$patch({ param: { publicId }, json })));

export const useSaveContact = (contactId: string) =>
  useAdminAction((json: ContactPatchInput) => unwrap(api.api.admin.contacts[':contactId'].$patch({ param: { contactId }, json })));

export const useSaveOverride = () => useAdminAction((json: SpatialOverrideInput) => unwrap(api.api.admin.spatial.overrides.$patch({ json })));
