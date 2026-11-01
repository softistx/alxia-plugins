import { loadBell, markBell } from '../server/bell';

/** A resource route (no UI): what the bell in the host's shell reads and writes. */
export const loader = loadBell;
export const action = markBell;
