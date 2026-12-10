import { ValidationError } from '@nitw/shared';
import type { z } from 'zod';

/** For hono/validator callbacks: returns the parsed value or throws the typed 422. */
export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new ValidationError(
    'Validation failed',
    result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  );
}
