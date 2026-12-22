import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { waitFor } from '@testing-library/react-native';

import { registerDevice, releaseDevice, unregisterDevice } from '../../../api/devices';
import { ApiError } from '../../../api/errors';
import { registerPush, unregisterPush } from '../push';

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

const TOKEN_KEY = 'push.token';
const TOKEN = 'ExponentPushToken[abc]';
const NEW_TOKEN = 'ExponentPushToken[new]';
const granted = { granted: true, canAskAgain: true, status: 'granted' };

const getPerms = jest.mocked(Notifications.getPermissionsAsync);
const getToken = jest.mocked(Notifications.getExpoPushTokenAsync);
const register = jest.mocked(registerDevice);
const unregister = jest.mocked(unregisterDevice);
const release = jest.mocked(releaseDevice);

const apiError = (status: number) => new ApiError(status, `HTTP ${status}`);
const never = () => new Promise<void>(() => undefined);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  getPerms.mockResolvedValue(granted as never);
  getToken.mockResolvedValue({ type: 'expo', data: TOKEN } as never);
  Constants.executionEnvironment = 'bare' as never;
  Constants.expoConfig = { extra: { eas: { projectId: 'proj-1' } } } as never;
});

afterEach(async () => {
  jest.useRealTimers();
  await unregisterPush();
});

describe('signed-in sign-out', () => {
  it('sends DELETE with the registered token and never calls release when DELETE succeeds', async () => {
    await registerPush();

    await unregisterPush();

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(unregister).toHaveBeenCalledWith(TOKEN);
    expect(release).not.toHaveBeenCalled();
  });

  it('falls back to release with the same token once when DELETE comes back 401', async () => {
    await registerPush();
    unregister.mockRejectedValueOnce(apiError(401));

    await unregisterPush();

    expect(unregister).toHaveBeenCalledWith(TOKEN);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(TOKEN);
  });

  it.each([403, 404, 500])('does not release and still resolves when DELETE comes back %i', async (status) => {
    await registerPush();
    unregister.mockRejectedValueOnce(apiError(status));

    await expect(unregisterPush()).resolves.toBeUndefined();

    expect(unregister).toHaveBeenCalledWith(TOKEN);
    expect(release).not.toHaveBeenCalled();
  });

  it('does not release and still resolves when DELETE fails with a network error', async () => {
    await registerPush();
    unregister.mockRejectedValueOnce(new Error('Network request failed'));

    await expect(unregisterPush()).resolves.toBeUndefined();

    expect(release).not.toHaveBeenCalled();
  });
});

describe('dead-session sign-out', () => {
  it('releases the token without ever sending DELETE', async () => {
    await registerPush();

    await unregisterPush(false);

    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(TOKEN);
    expect(unregister).not.toHaveBeenCalled();
  });
});

describe('when the 401 fallback release fails', () => {
  it('resolves without throwing when release also rejects', async () => {
    await registerPush();
    unregister.mockRejectedValueOnce(apiError(401));
    release.mockRejectedValueOnce(new Error('Network request failed'));

    await expect(unregisterPush()).resolves.toBeUndefined();

    expect(release).toHaveBeenCalledWith(TOKEN);
  });

  it('still resolves at 3000 ms when release never answers', async () => {
    jest.useFakeTimers();
    await registerPush();
    unregister.mockRejectedValueOnce(apiError(401));
    release.mockImplementationOnce(never);

    let settled = false;
    const done = unregisterPush().then(() => (settled = true));
    await jest.advanceTimersByTimeAsync(2999);
    expect(settled).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await done;

    expect(settled).toBe(true);
    expect(release).toHaveBeenCalledWith(TOKEN);
  });
});

describe('stored token', () => {
  it('after a restart releases the stored token on a 401 and clears the storage key', async () => {
    await AsyncStorage.setItem(TOKEN_KEY, TOKEN);
    unregister.mockRejectedValueOnce(apiError(401));

    await unregisterPush();

    expect(register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledWith(TOKEN);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(TOKEN);
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('clears the stored token before the network call settles, and a second sign-out meanwhile sends nothing', async () => {
    await registerPush();
    let answer: () => void = () => undefined;
    unregister.mockImplementationOnce(() => new Promise<void>((resolve) => (answer = resolve)));

    const first = unregisterPush();
    await waitFor(() => expect(unregister).toHaveBeenCalledTimes(1));
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();

    const second = unregisterPush();
    answer();
    await Promise.all([first, second]);

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();
  });
});

describe('concurrent sign-out', () => {
  it('sends DELETE only once when two sign-outs start at the same time', async () => {
    await registerPush();

    await Promise.all([unregisterPush(), unregisterPush()]);

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();
  });

  it('after a restart sends DELETE only once when two sign-outs start at the same time', async () => {
    await AsyncStorage.setItem(TOKEN_KEY, TOKEN);

    await Promise.all([unregisterPush(), unregisterPush()]);

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(unregister).toHaveBeenCalledWith(TOKEN);
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('a dead-session sign-out after a restart releases only once when two start at the same time', async () => {
    await AsyncStorage.setItem(TOKEN_KEY, TOKEN);

    await Promise.all([unregisterPush(false), unregisterPush(false)]);

    expect(release).toHaveBeenCalledTimes(1);
    expect(unregister).not.toHaveBeenCalled();
  });

  it('a later sign-out runs again once the earlier one has finished', async () => {
    await registerPush();
    await unregisterPush();
    await AsyncStorage.setItem(TOKEN_KEY, NEW_TOKEN);

    await unregisterPush();

    expect(unregister).toHaveBeenCalledTimes(2);
    expect(unregister).toHaveBeenLastCalledWith(NEW_TOKEN);
  });
});

describe('nothing to remove', () => {
  it('makes no network call when nothing is registered or stored', async () => {
    await unregisterPush();
    await unregisterPush(false);

    expect(unregister).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });
});

describe('signing in again after a release', () => {
  it('registers the new token and removes that one on the next sign-out', async () => {
    await registerPush();
    unregister.mockRejectedValueOnce(apiError(401));
    await unregisterPush();
    getToken.mockResolvedValue({ type: 'expo', data: NEW_TOKEN } as never);

    await registerPush();
    expect(register).toHaveBeenLastCalledWith(NEW_TOKEN, expect.any(String));
    expect(await AsyncStorage.getItem(TOKEN_KEY)).toBe(NEW_TOKEN);

    await unregisterPush();
    expect(register).toHaveBeenCalledTimes(2);
    expect(unregister).toHaveBeenLastCalledWith(NEW_TOKEN);
    expect(release).toHaveBeenCalledTimes(1);
  });
});
