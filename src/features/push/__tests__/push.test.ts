import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

import { registerDevice, releaseDevice, unregisterDevice } from '../../../api/devices';
import { ApiError } from '../../../api/errors';
import { pushDenied, registerPush, unregisterPush } from '../push';

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationHandler: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
}));
jest.mock('../../../api/devices', () => ({
  registerDevice: jest.fn(async () => undefined),
  unregisterDevice: jest.fn(async () => undefined),
  releaseDevice: jest.fn(async () => undefined),
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'bare', expoConfig: { extra: { eas: { projectId: 'proj-1' } } } },
  ExecutionEnvironment: { Bare: 'bare', StoreClient: 'storeClient' },
}));

const ASKED_KEY = 'push.permissionAsked';
const TOKEN = 'ExponentPushToken[abc]';
const granted = { granted: true, canAskAgain: true, status: 'granted' };
const notAsked = { granted: false, canAskAgain: true, status: 'undetermined' };
const refused = { granted: false, canAskAgain: false, status: 'denied' };

const getPerms = jest.mocked(Notifications.getPermissionsAsync);
const requestPerms = jest.mocked(Notifications.requestPermissionsAsync);
const getToken = jest.mocked(Notifications.getExpoPushTokenAsync);
const register = jest.mocked(registerDevice);
const unregister = jest.mocked(unregisterDevice);
const release = jest.mocked(releaseDevice);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  getPerms.mockResolvedValue(granted as never);
  requestPerms.mockResolvedValue(granted as never);
  getToken.mockResolvedValue({ type: 'expo', data: TOKEN } as never);
  Constants.executionEnvironment = 'bare' as never;
  Constants.expoConfig = { extra: { eas: { projectId: 'proj-1' } } } as never;
});

afterEach(async () => {
  jest.useRealTimers();
  // Clears the module-level "registered" token so one test cannot leak into the next.
  await unregisterPush();
});

describe('registerPush', () => {
  it('registers the token and platform when permission is granted', async () => {
    await registerPush();

    expect(getToken).toHaveBeenCalledWith({ projectId: 'proj-1' });
    expect(register).toHaveBeenCalledWith(TOKEN, expect.stringMatching(/^(ios|android)$/));
    expect(requestPerms).not.toHaveBeenCalled();
  });

  it('asks once when not yet granted, can ask, and never asked before', async () => {
    getPerms.mockResolvedValue(notAsked as never);

    await registerPush();

    expect(requestPerms).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(ASKED_KEY)).toBe('1');
  });

  it('registers when the user grants the prompt', async () => {
    getPerms.mockResolvedValue(notAsked as never);

    await registerPush();

    expect(register).toHaveBeenCalledWith(TOKEN, expect.any(String));
  });

  it('does not ask again after a refusal', async () => {
    getPerms.mockResolvedValue(notAsked as never);
    requestPerms.mockResolvedValue({ granted: false, canAskAgain: true, status: 'denied' } as never);

    await registerPush();
    await registerPush();

    expect(requestPerms).toHaveBeenCalledTimes(1);
    expect(register).not.toHaveBeenCalled();
  });

  it('does not ask and does not register when the system will not ask again', async () => {
    getPerms.mockResolvedValue(refused as never);

    await registerPush();

    expect(requestPerms).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(ASKED_KEY)).toBeNull();
  });

  it('does nothing in Expo Go', async () => {
    Constants.executionEnvironment = 'storeClient' as never;

    await registerPush();

    expect(getPerms).not.toHaveBeenCalled();
    expect(getToken).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });

  it('does not register without a project id', async () => {
    Constants.expoConfig = { extra: {} } as never;

    await registerPush();

    expect(getToken).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });
});

describe('unregisterPush', () => {
  it('removes the same token that the earlier registration sent', async () => {
    await registerPush();

    await unregisterPush();

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(unregister).toHaveBeenCalledWith(TOKEN);
  });

  it('does nothing on a second call', async () => {
    await registerPush();
    await unregisterPush();

    await unregisterPush();

    expect(unregister).toHaveBeenCalledTimes(1);
  });

  it('does nothing when nothing was registered', async () => {
    await unregisterPush();

    expect(unregister).not.toHaveBeenCalled();
  });

  it('returns within 3 s even when the server never answers', async () => {
    jest.useFakeTimers();
    await registerPush();
    unregister.mockImplementationOnce(() => new Promise<void>(() => undefined));

    let settled = false;
    const done = unregisterPush().then(() => (settled = true));
    await jest.advanceTimersByTimeAsync(2999);
    expect(settled).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await done;

    expect(settled).toBe(true);
    expect(unregister).toHaveBeenCalledWith(TOKEN);
  });

  it('does not throw when the server rejects', async () => {
    await registerPush();
    unregister.mockRejectedValueOnce(new Error('offline'));

    await expect(unregisterPush()).resolves.toBeUndefined();
  });

  it('releases the token alone, not DELETE, when the session is dead', async () => {
    await registerPush();

    await unregisterPush(false);

    expect(release).toHaveBeenCalledWith(TOKEN);
    expect(unregister).not.toHaveBeenCalled();
  });

  it('releases the token alone when the signed-in DELETE comes back 401 (the session died meanwhile)', async () => {
    await registerPush();
    unregister.mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));

    await unregisterPush();

    expect(unregister).toHaveBeenCalledWith(TOKEN);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(TOKEN);
  });

  it('does not release when the signed-in DELETE fails for another reason', async () => {
    await registerPush();
    unregister.mockRejectedValueOnce(new ApiError(503, 'Service unavailable'));

    await expect(unregisterPush()).resolves.toBeUndefined();

    expect(release).not.toHaveBeenCalled();
  });

  it('does not throw when the release after a 401 fails too', async () => {
    await registerPush();
    unregister.mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));
    release.mockRejectedValueOnce(new Error('offline'));

    await expect(unregisterPush()).resolves.toBeUndefined();

    expect(release).toHaveBeenCalledWith(TOKEN);
  });

  it('after a restart reads the stored token, removes it, and a second call is a no-op', async () => {
    // A restart empties the module's in-memory token; only the stored one is left.
    await AsyncStorage.setItem('push.token', TOKEN);

    await unregisterPush(false);
    await unregisterPush(false);

    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(TOKEN);
    expect(await AsyncStorage.getItem('push.token')).toBeNull();
  });
});

describe('pushDenied', () => {
  it('is true only when not granted and the system will not ask again', async () => {
    getPerms.mockResolvedValue(refused as never);
    await expect(pushDenied()).resolves.toBe(true);

    getPerms.mockResolvedValue(notAsked as never);
    await expect(pushDenied()).resolves.toBe(false);

    getPerms.mockResolvedValue(granted as never);
    await expect(pushDenied()).resolves.toBe(false);
  });
});
