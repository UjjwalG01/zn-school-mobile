// Starting and ending a trip or working hours (docs/project/TRANSPORT_DRIVER_PLAN.md §4.3). Online only: the server makes a repeat
// safe, so after a lost answer the driver presses again. Each returns whether it was done; a failure is shown as a toast.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { QueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { Alert, PermissionsAndroid, Platform } from 'react-native';

import {
  completeTrip,
  type DriverMe,
  type DriverSession,
  type DriverTrip,
  endSession,
  openWorkingHours,
  startTrip,
} from '../../api/driver';
import { ApiError, errorAction } from '../../api/errors';
import { driverMeKey } from '../../auth/queries';
import { t } from '../../i18n';
import { showToast } from '../../lib/toast';
import { deviceLabel, DISCLOSURE_KEY, startTracking, stopTracking, takeOver } from './gps/controller';
import { driverTripsKey } from './queries';

type Gps = DriverMe['gps'];

/** A two-button question; closing it counts as no. */
export const ask = (title: string, body: string, yes: string): Promise<boolean> =>
  new Promise((resolve) =>
    Alert.alert(
      title,
      body,
      [
        { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
        { text: yes, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );

/** Before the first start: what is recorded, when, who sees it and how it stops (ADR-0099 D9). Once per signed-in person. */
async function disclosureAccepted(): Promise<boolean> {
  if ((await AsyncStorage.getItem(DISCLOSURE_KEY).catch(() => null)) === 'yes') return true;
  if (!(await ask(t('driver.disclosure.title'), t('driver.disclosure.body'), t('driver.disclosure.accept')))) return false;
  await AsyncStorage.setItem(DISCLOSURE_KEY, 'yes').catch(() => undefined);
  return true;
}

/** Asked, not required: a refusal shows on the tracking banner and the trip still starts (the school runs it anyway). */
async function askPermissions(): Promise<void> {
  await Location.requestForegroundPermissionsAsync().catch(() => undefined);
  // Android 13 and later show the tracking notification only with this permission.
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => undefined);
  }
}

/** A failed start/end as words in the app's language. Only a 400 keeps the server's own words: it names the rule (too early, no vehicle). */
export function sendErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return t('common.offline');
  switch (errorAction(error)) {
    case 'offline':
      return t('common.offline');
    case 'validation':
      return error.message;
    case 'conflict':
      return t('driver.error.conflict');
    case 'forbidden':
    case 'feature-denied':
      return t('driver.error.forbidden');
    default:
      return t('driver.error.failed');
  }
}

async function send(queryClient: QueryClient, tenantId: string, job: () => Promise<unknown>): Promise<boolean> {
  try {
    await job();
    return true;
  } catch (error) {
    showToast(sendErrorText(error), 'error');
    return false;
  } finally {
    void queryClient.invalidateQueries({ queryKey: driverMeKey(tenantId) });
    void queryClient.invalidateQueries({ queryKey: driverTripsKey(tenantId) });
  }
}

/** The phone follows the session the server answered with: open, it captures; ended or none, it stops. */
async function follow(tenantId: string, session: DriverSession | null, gps: Gps): Promise<void> {
  if (session && !session.endedAt) await startTracking(tenantId, session, gps);
  else await stopTracking();
}

export async function beginTrip(queryClient: QueryClient, tenantId: string, trip: DriverTrip, gps: Gps): Promise<boolean> {
  if (!(await ask(t('driver.trip.start'), t('driver.trip.startConfirm', { route: trip.routeName }), t('driver.trip.start')))) return false;
  if (!(await disclosureAccepted())) return false;
  await askPermissions();
  return send(queryClient, tenantId, async () => {
    const { session } = await startTrip(trip.id, deviceLabel());
    await follow(tenantId, session, gps);
  });
}

/** A trip completed inside working hours leaves that session open, and the phone goes on capturing for it. */
export async function finishTrip(queryClient: QueryClient, tenantId: string, trip: DriverTrip, gps: Gps): Promise<boolean> {
  if (!(await ask(t('driver.trip.complete'), t('driver.trip.completeConfirm'), t('driver.trip.complete')))) return false;
  return send(queryClient, tenantId, async () => {
    const { session } = await completeTrip(trip.id);
    await follow(tenantId, session, gps);
  });
}

export async function beginWorkingHours(queryClient: QueryClient, tenantId: string, vehicleId: string, gps: Gps): Promise<boolean> {
  if (!(await disclosureAccepted())) return false;
  await askPermissions();
  return send(queryClient, tenantId, async () => follow(tenantId, await openWorkingHours(vehicleId, deviceLabel()), gps));
}

export async function finishWorkingHours(queryClient: QueryClient, tenantId: string, sessionId: string): Promise<boolean> {
  if (!(await ask(t('driver.hours.end'), t('driver.hours.endConfirm'), t('driver.hours.end')))) return false;
  return send(queryClient, tenantId, async () => {
    await endSession(sessionId);
    await stopTracking();
  });
}

/** "Continue on this phone" for a session another phone started. */
export async function continueHere(queryClient: QueryClient, tenantId: string, session: DriverSession, gps: Gps): Promise<boolean> {
  if (!(await disclosureAccepted())) return false;
  await askPermissions();
  return send(queryClient, tenantId, () => takeOver(tenantId, session, gps));
}
