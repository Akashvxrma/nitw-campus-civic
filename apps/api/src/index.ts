import { app } from './app';
import { scheduled } from './features/sla/scheduled';

export default { fetch: app.fetch, scheduled };
