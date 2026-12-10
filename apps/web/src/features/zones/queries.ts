import type { BlockProfile, PublicIdZoneCode, ZoneProfile, ZoneScore } from '@nitw/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api-client';
import { unwrap } from '../../lib/errors';

export const useZones = () => useQuery({ queryKey: ['zones'], queryFn: () => unwrap<{ zones: ZoneScore[] }>(api.api.zones.$get()) });

export const useZone = (zoneId: PublicIdZoneCode) =>
  useQuery({ queryKey: ['zone', zoneId], queryFn: () => unwrap<ZoneProfile>(api.api.zones[':zoneId'].$get({ param: { zoneId } })) });

export const useBlock = (anchorId: string) =>
  useQuery({ queryKey: ['block', anchorId], queryFn: () => unwrap<BlockProfile>(api.api.blocks[':anchorId'].$get({ param: { anchorId } })) });
