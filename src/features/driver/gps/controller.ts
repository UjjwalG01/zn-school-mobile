// Starts and stops the position updates of the phone, and follows what the server says is open (docs/project/TRANSPORT_DRIVER_PLAN.md
// §4.4). Android: a foreground service, so it starts only while the app is open and ends when the app is swiped away.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Location from 'expo-location';

import { type DriverMe, type DriverSession, resumeSession } from '../../../api/driver';
import { getSession } from '../../../auth/session';
import { t } from '../../../i18n';
import { createOrder } from '../../../lib/inOrder';
import { wipeQueue } from './queue';
import { getTracking, loadRecord, saveRecord, setTracking, type TrackingProblem, type TrackingRecord } from './record';
import { flush, resumeUploads, setSessionClosedHandler } from './uploader';

export const LOCATION_TASK = 'zn-driver-location';
/** Set when the driver accepted the disclosure (ADR-0099 D9); a sign-out removes it, so the next person reads it too. */
export const DISCLOSURE_KEY = 'zn-tracking-disclosure';

const inOrder = createOrder();

/** When this phone last started or stopped: an answer of `me` asked for earlier says nothing about it. */
let changedAt = Date.now();

/** Why the phone cannot give positions now, or null. Asking for the permission is the screen's job. */
export async function locationProblem(): Promise<TrackingProblem | null> {
  const permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted) return 'permission';
  if (permission.android && permission.android.accuracy !== 'fine') return 'precise-off';
  return (await Location.hasServicesEnabledAsync()) ? null : 'services-off';
}

async function startUpdates(gps: DriverMe['gps']): Promise<TrackingProblem | null> {
  try {
    const problem = await locationProblem();
    if (problem) return problem;
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: gps.intervalSeconds * 1000,
      // By time only: with a distance, a bus that stands still would look silent (the task thins the fixes itself).
      distanceInterval: 0,
      foregroundService: {
        notificationTitle: t('driver.tracking.notificationTitle'),
        notificationBody: t('driver.tracking.notificationBody'),
        killServiceOnDestroy: true,
      },
    });
    return null;
  } catch {
    return 'failed';
  }
}

async function begin(tenantId: string, session: DriverSession, gps: DriverMe['gps']): Promise<TrackingProblem | null> {
  const before = await loadRecord();
  changedAt = Date.now();
  await saveRecord({
    tenantId,
    sessionId: session.id,
    // Kept after a trip was completed inside working hours: a session an administrator opens for it is still this phone's.
    tripId: session.tripId ?? (before?.sessionId === session.id ? before.tripId : null),
    mode: session.mode,
    expiresAt: session.expiresAt,
    gps,
    on: true,
    // The same session goes on counting; another starts at 0.
    dropped: before?.sessionId === session.id ? (before.dropped ?? 0) : 0,
  });
  const problem = await startUpdates(gps);
  setTracking({ problem, elsewhere: null });
  return problem;
}

async function end(): Promise<void> {
  const record = await loadRecord().catch(() => null);
  changedAt = Date.now();
  // Stopped (completed, ended, closed on the server): the lost count of that session is done with.
  if (record?.on) await saveRecord({ ...record, on: false, dropped: 0 });
  setTracking({ problem: null });
  try {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  } catch {
    // The record says off: the next fix is not kept, and stops the updates again.
  }
}

/** After the server opened the session (a trip started, working hours opened). Says why no positions come, or null. */
export const startTracking = (tenantId: string, session: DriverSession, gps: DriverMe['gps']): Promise<TrackingProblem | null> =>
  inOrder(() => begin(tenantId, session, gps));

/** Capture stops; the points still waiting are sent. */
export async function stopTracking(): Promise<void> {
  await inOrder(end);
  void flush();
}

/** The phone's name, which administrators see on the session. */
export const deviceLabel = (): string | undefined => Constants.deviceName?.slice(0, 80);

/** "Continue on this phone": the session another phone started. */
export async function takeOver(tenantId: string, session: DriverSession, gps: DriverMe['gps']): Promise<TrackingProblem | null> {
  const resumed = await resumeSession(session.id, deviceLabel());
  return startTracking(tenantId, resumed, gps);
}

const ownSession = (record: TrackingRecord | null, tenantId: string, open: DriverSession): boolean =>
  record?.tenantId === tenantId &&
  (record.sessionId === open.id || (open.tripId !== null && open.tripId === record.tripId));

/** An answer of `GET /portal/driver/me` asked for at `askedAt`: start, go on or stop as the server says. Never rejects. */
export function followMe(tenantId: string, me: DriverMe | null, askedAt: number): Promise<void> {
  return inOrder(async () => {
    if (askedAt < changedAt || getSession().tenantId !== tenantId) return;
    resumeUploads();
    const record = await loadRecord();
    const open = me?.openSession ?? null;
    if (me && open && ownSession(record, tenantId, open)) {
      await begin(tenantId, open, me.gps);
      return;
    }
    if (record?.on && record.tenantId === tenantId) await end();
    setTracking({ elsewhere: open });
  })
    .catch(() => undefined)
    .then(() => void flush());
}

/** Signed out. By the person: nothing of them stays. Forced: the points stay, the server takes them for 24 h from the same driver. */
export async function leaveTracking(wipe: boolean): Promise<void> {
  await inOrder(async () => {
    await end();
    setTracking({ elsewhere: null });
    if (wipe) await Promise.all([wipeQueue(), saveRecord(null), AsyncStorage.removeItem(DISCLOSURE_KEY).catch(() => undefined)]);
  });
}

setSessionClosedHandler(async (sessionId) => {
  await inOrder(async () => {
    if (getTracking().record?.sessionId === sessionId) await end();
  });
});
