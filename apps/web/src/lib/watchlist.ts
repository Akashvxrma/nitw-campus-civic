// The only record of what was filed or confirmed anonymously: the server keeps no user link, so it lives in
// this browser. Cleared on sign-out and when the session dies, so the next person on a shared machine cannot read it.
const KEY = 'nitw-anon-watch';
const MAX = 50;

export type Watched = { publicId: string; title: string; kind: 'reported' | 'observed'; at: number };

function stored(): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
  } catch {
    return []; // a hand-edited or truncated value is treated as empty and overwritten by the next entry
  }
}

export function readWatchlist(): Watched[] {
  const raw = stored();
  if (!Array.isArray(raw)) return [];
  return (raw as Partial<Watched>[]).filter((w): w is Watched => typeof w?.publicId === 'string' && typeof w.title === 'string');
}

/** False when the browser refuses storage: the report itself has already been accepted by then. */
export function watch(entry: Omit<Watched, 'at'>): boolean {
  try {
    const others = readWatchlist().filter((w) => w.publicId !== entry.publicId);
    window.localStorage.setItem(KEY, JSON.stringify([{ ...entry, at: Date.now() }, ...others].slice(0, MAX)));
    return true;
  } catch {
    return false;
  }
}

export const unwatch = (publicId: string) => window.localStorage.setItem(KEY, JSON.stringify(readWatchlist().filter((w) => w.publicId !== publicId)));
// Optional access: the session store also calls this where there is no window (tests, workers).
export const clearWatchlist = () => globalThis.window?.localStorage?.removeItem(KEY);
