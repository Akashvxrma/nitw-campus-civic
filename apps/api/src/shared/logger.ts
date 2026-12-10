type Fields = Record<string, unknown>;

function line(level: 'info' | 'error', message: string, fields: Fields): string {
  return JSON.stringify({ level, message, time: new Date().toISOString(), ...fields });
}

export const logger = {
  info: (message: string, fields: Fields = {}) => console.info(line('info', message, fields)),
  error: (message: string, fields: Fields = {}) => console.error(line('error', message, fields)),
};
