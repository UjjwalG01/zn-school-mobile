// The positions not sent yet: the one offline write of this app (backend ADR-0099 D8). One AsyncStorage key per point, so the task
// and the uploader never rewrite the same value.
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { LocationPoint } from '../../../api/driver';
import { createOrder } from '../../../lib/inOrder';
import { newUuid } from '../../../lib/uuid';
import { getTracking, setTracking } from './record';

const PREFIX = 'gpsq:';
export const MAX_POINTS = 2_000;
export const MAX_AGE_MS = 6 * 60 * 60_000;
export const BATCH_SIZE = 100;

interface QueuedKey {
  key: string;
  tenantId: string;
  sessionId: string;
  sequence: number;
}

export interface Batch {
  sessionId: string;
  keys: string[];
  points: LocationPoint[];
}

/** A wipe waits for the writes before it, and a write after a stop does nothing: no position is left behind by a sign-out. */
const inOrder = createOrder();

let lastSequence = 0;
/** Milliseconds times 100: increasing across restarts without a stored counter. */
function nextSequence(): number {
  lastSequence = Math.max(lastSequence + 1, Date.now() * 100);
  return lastSequence;
}

/** Oldest first. */
async function queuedKeys(): Promise<QueuedKey[]> {
  const keys = await AsyncStorage.getAllKeys();
  return keys
    .filter((key) => key.startsWith(PREFIX))
    .map((key) => {
      const [, tenantId = '', sessionId = '', sequence = ''] = key.split(':');
      return { key, tenantId, sessionId, sequence: Number(sequence) };
    })
    .sort((a, b) => a.sequence - b.sequence);
}

export const countDropped = (count: number) => setTracking({ dropped: getTracking().dropped + count });

export async function removePoints(keys: string[]): Promise<void> {
  if (keys.length > 0) await AsyncStorage.multiRemove(keys);
  setTracking({ waiting: (await queuedKeys()).length });
}

/** Counts what waits on the phone (the count in memory starts at 0 after a restart). */
export const countWaiting = (): Promise<void> => removePoints([]);

/** Queues one reading for the session being captured. Past the limits the oldest points go, and are counted. */
export const enqueue = (reading: Omit<LocationPoint, 'sourceEventId' | 'sequence'>): Promise<void> =>
  inOrder(async () => {
    const { record } = getTracking();
    if (!record?.on) return;
    const point: LocationPoint = { sourceEventId: newUuid(), sequence: nextSequence(), ...reading };
    try {
      await AsyncStorage.setItem(`${PREFIX}${record.tenantId}:${record.sessionId}:${point.sequence}`, JSON.stringify(point));
    } catch {
      return countDropped(1); // the phone's storage is full
    }
    const all = await queuedKeys();
    const oldest = (Date.now() - MAX_AGE_MS) * 100;
    const over = all.filter((entry, index) => index < all.length - MAX_POINTS || entry.sequence < oldest);
    if (over.length === 0) return setTracking({ waiting: all.length });
    countDropped(over.length);
    await removePoints(over.map((entry) => entry.key));
  });

/** The oldest points of one session of this school, or null when nothing waits. A point that cannot be read is in `keys` only. */
export async function nextBatch(tenantId: string): Promise<Batch | null> {
  const mine = (await queuedKeys()).filter((entry) => entry.tenantId === tenantId);
  const sessionId = mine[0]?.sessionId;
  if (sessionId === undefined) return null;
  const keys = mine
    .filter((entry) => entry.sessionId === sessionId)
    .slice(0, BATCH_SIZE)
    .map((entry) => entry.key);
  const points = (await AsyncStorage.multiGet(keys)).flatMap(([, raw]) => {
    try {
      return raw ? [JSON.parse(raw) as LocationPoint] : [];
    } catch {
      return [];
    }
  });
  return { sessionId, keys, points };
}

export const wipeQueue = (): Promise<void> =>
  inOrder(async () => removePoints((await queuedKeys()).map((entry) => entry.key)));
