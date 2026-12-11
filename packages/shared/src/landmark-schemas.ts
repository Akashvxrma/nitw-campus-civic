import { z } from 'zod';

/**
 * One hand-modelled campus landmark served from /models/campus/. A real Blender export replaces a starter
 * mesh by overwriting its .glb and adjusting this entry; the model's origin is the footprint centroid,
 * +Y up, -Z north, metres.
 */
export const landmarkSchema = z.strictObject({
  osmId: z.string().regex(/^(way|relation)\/\d+$/),
  name: z.string().trim().min(1).max(120),
  modelUrl: z.string().regex(/^\/models\/campus\/[\w-]+\.glb$/),
  bearingDeg: z.number().min(-360).max(360),
  scale: z.number().positive().max(10),
  groundOffsetM: z.number().min(-20).max(20),
  levels: z.number().int().min(1).max(40),
});

export const landmarkManifestSchema = z.strictObject({
  version: z.literal(1),
  landmarks: z.array(landmarkSchema).max(50).refine((all) => new Set(all.map((l) => l.osmId)).size === all.length, {
    message: 'Each osmId may appear once',
  }),
});

export type Landmark = z.infer<typeof landmarkSchema>;
export type LandmarkManifest = z.infer<typeof landmarkManifestSchema>;
