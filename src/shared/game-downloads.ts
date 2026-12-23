/**
 * Setup wizard of the pNextClient fork, for players without the native helper. The fork attaches
 * it to every release under this fixed name, so the link always serves the latest one. The helper
 * and the launcher do not use it: they install a release checked against its description.
 */
export const PNEXTCLIENT_DOWNLOAD_URL =
  'https://github.com/keenplify/pNextClient/releases/latest/download/CounterStrike-pNextClient-Setup.exe'
