import type { Pulse, PulseQuery } from '@nitw/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api-client';
import { unwrap } from '../../lib/errors';

export const usePulse = (filter: PulseQuery) =>
  useQuery({
    queryKey: ['pulse', filter],
    queryFn: () => unwrap<Pulse>(api.api.pulse.$get({ query: filter })),
    placeholderData: (previous) => previous,
  });
