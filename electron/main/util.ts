import { app } from 'electron';

/** Never in the installed app: a NODE_ENV of the computer would open whatever answers on the port. */
export function isDev(): boolean {
  return !app.isPackaged && process.env.NODE_ENV === 'development';
}