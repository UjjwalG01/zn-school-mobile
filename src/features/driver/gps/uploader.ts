// Sends the queued positions, oldest first, one session per request. Only a new fix (or opening the app) triggers it: no timer.
import { type IngestionResult, sendLocations } from '../../../api/driver';
import { ApiError } from '../../../api/errors';
import { getSession } from '../../../auth/session';
import { countDropped, nextBatch, removePoints } from './queue';
import { getTracking, setTracking } from './record';

const FIRST_DELAY_MS = 5_000;
export const MAX_DELAY_MS = 2 * 60_000;

let running: Promise<void> | null = null;
let failures = 0;
let nextTryAt = 0;
let paused = false;
let onClosed: (sessionId: string) => Promise<void> = () => Promise.resolve();

/** Called when the server says that a session is over. */
export const setSessionClosedHandler = (handler: typeof onClosed) => {
  onClosed = handler;
};

/** The app was opened and the server answered: a refused login or a delay no longer counts. */
export function resumeUploads(): void {
  paused = false;
  failures = 0;
  nextTryAt = 0;
}

/** Sends all that waits. Never rejects; a call during a run joins it. */
export function flush(): Promise<void> {
  running ??= drain()
    .catch(() => undefined) // the phone's storage failed: the next fix tries again
    .finally(() => {
      running = null;
    });
  return running;
}

type Verdict = 'drop' | 'pause' | 'later';

/** An answer without an error code is not the API's (the login page of a Wi-Fi, a proxy), so it decides nothing. */
function verdict(error: unknown): Verdict {
  if (!(error instanceof ApiError) || !error.errorCode) return 'later';
  if (error.status === 401 || error.status === 403) return 'pause';
  return error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429 ? 'drop' : 'later';
}

async function drain(): Promise<void> {
  for (;;) {
    const { tenantId } = getSession(); // null when nobody is signed in
    const wait = nextTryAt - Date.now();
    // A wait longer than the longest delay: the phone's clock was set back.
    if (paused || (wait > 0 && wait <= MAX_DELAY_MS) || !tenantId) return;
    const batch = await nextBatch(tenantId);
    if (!batch) return;
    if (batch.points.length === 0) {
      await removePoints(batch.keys);
      continue;
    }
    // The client sends the school selected now: never one school's points to another.
    if (getSession().tenantId !== tenantId) return;

    let sessionOpen: boolean;
    let rejected: IngestionResult['rejected'];
    try {
      ({ sessionOpen, rejected } = await sendLocations(batch.sessionId, batch.points));
      if (typeof sessionOpen !== 'boolean') throw new Error('Not an answer of the API');
    } catch (error) {
      const what = verdict(error);
      if (what === 'drop') {
        // It can never succeed, and would block every point behind it.
        countDropped(batch.points.length);
        await removePoints(batch.keys);
        continue;
      }
      if (what === 'pause') paused = true;
      nextTryAt = Date.now() + Math.min(FIRST_DELAY_MS * 2 ** failures, MAX_DELAY_MS);
      failures += 1;
      return;
    }
    failures = 0;
    nextTryAt = 0;
    // Refused points go too: they would be refused again.
    await removePoints(batch.keys);
    // The phone's time is ahead of the server's: every position is refused until the driver sets it right. A batch without
    // such a refusal proves the clock right again.
    const clockAhead = rejected?.some((point) => point.reason === 'future') === true;
    const clockFixed = !clockAhead && getTracking().problem === 'clock';
    setTracking({ lastUploadAt: Date.now(), ...(clockAhead ? { problem: 'clock' } : clockFixed ? { problem: null } : {}) });
    if (!sessionOpen) await onClosed(batch.sessionId);
  }
}

/** Test seam. */
export function resetUploaderForTests(): void {
  running = null;
  resumeUploads();
}
