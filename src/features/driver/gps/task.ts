// The location task: called by the OS with new fixes, also when no screen is open. Defined at global scope (root index.ts imports it).
import type { LocationObject } from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import '../../../bootstrap'; // a headless start mounts no layout
import { getSession, restoreSession } from '../../../auth/session';
import { LOCATION_TASK, stopTracking } from './controller';
import { enqueue } from './queue';
import { getTracking, loadRecord, setTracking, type TrackingRecord } from './record';
import { flush } from './uploader';

/** A bus that stands still says so this often (the server calls it weak after 60 s by default). */
const HEARTBEAT_MS = 30_000;

let last: { sessionId: string; fix: LocationObject } | null = null;

/** Near enough for tens of metres. */
function metersBetween(a: LocationObject['coords'], b: LocationObject['coords']): number {
  const radians = Math.PI / 180;
  const x = (b.longitude - a.longitude) * radians * Math.cos(((a.latitude + b.latitude) / 2) * radians);
  const y = (b.latitude - a.latitude) * radians;
  return Math.hypot(x, y) * 6_371_000;
}

/** Moved far enough, or 30 s passed (either way: a phone's clock can be set back). */
function worthKeeping(fix: LocationObject, record: TrackingRecord): boolean {
  if (last?.sessionId !== record.sessionId) return true;
  return (
    Math.abs(fix.timestamp - last.fix.timestamp) >= HEARTBEAT_MS ||
    metersBetween(last.fix.coords, fix.coords) >= record.gps.minDistanceMeters
  );
}

export async function onLocations({
  data,
  error,
}: Pick<TaskManager.TaskManagerTaskBody<{ locations?: LocationObject[] }>, 'data' | 'error'>): Promise<void> {
  const record = await loadRecord();
  // The OS restores a task at the next start of the app, whatever happened to the session.
  if (!record?.on) return stopTracking();
  if (error) return setTracking({ problem: 'failed' });
  if (getSession().status === 'booting') await restoreSession();

  for (const fix of data.locations ?? []) {
    // Nothing is recorded after the end the driver was shown, with or without a network.
    if (fix.timestamp > Date.parse(record.expiresAt)) return stopTracking();
    // A fix clears a location problem, not a wrong clock: only an accepted upload proves the clock right (uploader).
    setTracking({ lastFixAt: fix.timestamp, ...(getTracking().problem === 'clock' ? {} : { problem: null }) });
    if (!worthKeeping(fix, record)) continue;
    last = { sessionId: record.sessionId, fix };
    const { latitude, longitude, accuracy, speed, heading } = fix.coords;
    await enqueue({
      capturedAt: new Date(fix.timestamp).toISOString(),
      latitude,
      longitude,
      accuracyMeters: accuracy,
      speedMps: speed,
      headingDeg: heading,
    });
  }
  await flush();
}

TaskManager.defineTask(LOCATION_TASK, onLocations);

/** Test seam. */
export function resetTaskForTests(): void {
  last = null;
}
