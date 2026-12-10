const KEY = 'nitw-last-user';

export const rememberUser = (id: string) => window.localStorage.setItem(KEY, id);
export const lastUserId = () => window.localStorage.getItem(KEY);
/** Sign-out must also forget who was here. */
export const forgetUser = () => window.localStorage.removeItem(KEY);

let unreachable = false;
/** The boot-time session restore never got an answer (dead Wi-Fi that still reports "online"). */
export const markUnreachable = () => (unreachable = true);
export const serverUnreachable = () => unreachable || !navigator.onLine;
