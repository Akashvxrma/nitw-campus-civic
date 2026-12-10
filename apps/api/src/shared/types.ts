import type { RequestIdVariables } from 'hono/request-id';
import type { AuthUser } from '@nitw/shared';
import type { Bindings, Config } from './config';

export type AppEnv = {
  Bindings: Bindings;
  Variables: RequestIdVariables & { config: Config; user?: AuthUser };
};
