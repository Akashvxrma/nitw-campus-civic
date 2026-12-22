// Imported first by index.ts: Zod reads this while schemas are being defined.
// It otherwise probes for `new Function`, which the web app's CSP blocks and reports on every page load.
// Workers forbid it too, so nothing is lost there.
import { z } from 'zod';

z.config({ jitless: true });
