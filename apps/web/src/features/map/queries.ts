import type { MapQuery } from '@nitw/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api-client';
import { toApiError } from '../../lib/errors';
import { loadCampus } from './campus';

export const useCampus = () => useQuery({ queryKey: ['campus'], queryFn: loadCampus, staleTime: Infinity, gcTime: Infinity });

export const useCatalog = () =>
  useQuery({
    queryKey: ['catalog'],
    queryFn: async () => {
      const res = await api.api.spatial.catalog.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    staleTime: 5 * 60_000,
  });

export const useMapIssues = (filters: MapQuery) =>
  useQuery({
    queryKey: ['map-issues', filters],
    queryFn: async () => {
      // Empty filters are omitted: the API rejects blank enum values.
      const query = Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) as MapQuery;
      const res = await api.api.issues.map.$get({ query });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
