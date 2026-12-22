// Push registration (TRANSPORT_GUARDIAN_PLAN §6b, owner decision G6-2; backend ADR-0069). The Expo push token is sent to
// `POST /portal/devices` once per signed-in start; sign-out removes it before the tokens are wiped. Permission is asked once:
// a refusal is kept, nothing fails, and the inbox still works.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { registerDevice, releaseDevice, unregisterDevice } from '../../api/devices';
import { ApiError } from '../../api/errors';
import { t } from '../../i18n';

const ASKED_KEY = 'push.permissionAsked';
/** The registered token, kept across restarts so a sign-out after a restart can still remove it. */
const TOKEN_KEY = 'push.token';
const UNREGISTER_WAIT_MS = 3000;

/** The token this run registered, so sign-out can remove the same one. */
let registered: string | null = null;
let removing: Promise<void> | null = null;

// A push that arrives while the app is open is shown too (by default it would be silent).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function permissionGranted(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain || (await AsyncStorage.getItem(ASKED_KEY))) return false;
  await AsyncStorage.setItem(ASKED_KEY, '1');
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Registers this phone for push. Resolves quietly in Expo Go, without permission, without a project id or on another platform. */
export async function registerPush(): Promise<void> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  // Expo Go cannot receive remote push (Android, SDK 53+): only the EAS build registers.
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
  // Android 13+ shows the permission prompt only once a channel exists.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: t('push.channel'),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  if (!(await permissionGranted())) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await registerDevice(token, Platform.OS);
  registered = token;
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

const removeDevice = (token: string, live: boolean) =>
  live
    ? unregisterDevice(token).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) return releaseDevice(token);
        throw error;
      })
    : releaseDevice(token);

/**
 * Removes this phone's token. Signed in (`live`): the caller's own DELETE. A dead session cannot sign it (known, or the DELETE
 * comes back 401), so the token alone releases it. Waits at most 3 s, never throws: sign-out must not hang offline (offline, the
 * next sign-in here takes it over). A second call while one is running joins it.
 */
export function unregisterPush(live = true): Promise<void> {
  removing ??= removeToken(live).finally(() => (removing = null));
  return removing;
}

async function removeToken(live: boolean): Promise<void> {
  const token = registered ?? (await AsyncStorage.getItem(TOKEN_KEY).catch(() => null));
  if (!token) return;
  registered = null;
  await AsyncStorage.removeItem(TOKEN_KEY).catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    removeDevice(token, live).catch(() => undefined),
    new Promise((resolve) => (timer = setTimeout(resolve, UNREGISTER_WAIT_MS))),
  ]);
  clearTimeout(timer);
}

/** Whether notifications are off for this app (Profile shows a line). */
export async function pushDenied(): Promise<boolean> {
  const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  return !granted && !canAskAgain;
}
