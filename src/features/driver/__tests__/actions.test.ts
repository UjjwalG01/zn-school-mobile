import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { Alert, PermissionsAndroid, Platform } from 'react-native';

import * as api from '../../../api/driver';
import type { DriverMe, DriverSession, DriverTrip } from '../../../api/driver';
import { ApiError } from '../../../api/errors';
import { driverMeKey } from '../../../auth/queries';
import { showToast } from '../../../lib/toast';
import * as controller from '../gps/controller';
import { beginTrip, beginWorkingHours, continueHere, finishTrip, finishWorkingHours } from '../actions';
import { driverTripsKey } from '../queries';

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
}));
jest.mock('../../../api/driver');
jest.mock('../../../lib/toast', () => ({ showToast: jest.fn() }));
jest.mock('../gps/controller', () => ({
  DISCLOSURE_KEY: 'zn-tracking-disclosure',
  deviceLabel: jest.fn(() => 'Phone'),
  startTracking: jest.fn(async () => null),
  stopTracking: jest.fn(async () => undefined),
  takeOver: jest.fn(async () => null),
}));

const GPS: DriverMe['gps'] = { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 };
const TRIP = { id: 'T1' } as DriverTrip;
const OFFLINE = 'Could not reach the server. Check your connection and try again.';

const session = (over: Partial<DriverSession> = {}): DriverSession =>
  ({
    id: 'S1',
    mode: 'trip',
    vehicleId: 'v1',
    tripId: 'T1',
    deviceLabel: null,
    startedAt: '2026-11-25T10:00:00.000Z',
    expiresAt: '2026-11-25T22:00:00.000Z',
    endedAt: null,
    endReason: null,
    lastCapturedAt: null,
    lastReceivedAt: null,
    ...over,
  }) as DriverSession;

/** Answers each Alert in turn: `true` presses the last button (the affirmative one), `false` the first (cancel). */
function answerAlerts(...replies: boolean[]) {
  const queue = [...replies];
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => {
    const list = buttons ?? [];
    const yes = queue.shift() ?? false;
    (yes ? list[list.length - 1] : list[0])?.onPress?.();
  });
}

let client: QueryClient;

beforeEach(async () => {
  client = new QueryClient();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('zn-tracking-disclosure', 'yes');
  jest.mocked(api.startTrip).mockResolvedValue({ session: session() } as never);
  jest.mocked(api.completeTrip).mockResolvedValue({ session: null } as never);
  jest.mocked(api.openWorkingHours).mockResolvedValue(session({ mode: 'working_hours', tripId: null }));
  jest.mocked(api.endSession).mockResolvedValue(undefined as never);
  jest.mocked(api.resumeSession).mockResolvedValue(session());
});

afterEach(() => {
  client.clear();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe('beginTrip', () => {
  it('names the route in the start confirmation', async () => {
    answerAlerts(false);

    await beginTrip(client, 't1', { id: 'T1', routeName: 'North Loop' } as DriverTrip, GPS);

    expect(Alert.alert).toHaveBeenCalledWith('Start trip', 'Start North Loop? The position of the bus is sent until you complete it.', expect.any(Array), expect.any(Object));
  });

  it('does not send a request when the driver cancels the start confirmation', async () => {
    answerAlerts(false);

    await expect(beginTrip(client, 't1', TRIP, GPS)).resolves.toBe(false);

    expect(api.startTrip).not.toHaveBeenCalled();
  });

  it('does not send a request when the disclosure is declined', async () => {
    await AsyncStorage.removeItem('zn-tracking-disclosure');
    answerAlerts(true, false);

    await expect(beginTrip(client, 't1', TRIP, GPS)).resolves.toBe(false);

    expect(api.startTrip).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem('zn-tracking-disclosure')).toBeNull();
  });

  it('stores an accepted disclosure and does not ask it a second time', async () => {
    await AsyncStorage.removeItem('zn-tracking-disclosure');
    answerAlerts(true, true);
    await beginTrip(client, 't1', TRIP, GPS);

    expect(await AsyncStorage.getItem('zn-tracking-disclosure')).toBe('yes');
    jest.mocked(Alert.alert).mockClear();
    answerAlerts(true);
    await beginTrip(client, 't1', TRIP, GPS);

    // Only the start confirmation this time: the disclosure is not shown again.
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(api.startTrip).toHaveBeenCalledTimes(2);
  });

  it('asks for the location permission before starting', async () => {
    answerAlerts(true);

    await beginTrip(client, 't1', TRIP, GPS);

    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('asks for the notification permission only on Android 13 (API 33) and later', async () => {
    const request = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');
    jest.replaceProperty(Platform, 'OS', 'android');

    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(33);
    answerAlerts(true);
    await beginTrip(client, 't1', TRIP, GPS);
    expect(request).toHaveBeenCalledTimes(1);

    request.mockClear();
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(32);
    answerAlerts(true);
    await beginTrip(client, 't1', TRIP, GPS);
    expect(request).not.toHaveBeenCalled();
  });

  it('does not ask for the notification permission on iOS', async () => {
    const request = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');
    jest.replaceProperty(Platform, 'OS', 'ios');
    answerAlerts(true);

    await beginTrip(client, 't1', TRIP, GPS);

    expect(request).not.toHaveBeenCalled();
  });

  it('starts tracking the open session the server answered with', async () => {
    answerAlerts(true);

    await expect(beginTrip(client, 't1', TRIP, GPS)).resolves.toBe(true);

    expect(api.startTrip).toHaveBeenCalledWith('T1', 'Phone');
    expect(controller.startTracking).toHaveBeenCalledWith('t1', session(), GPS);
    expect(controller.stopTracking).not.toHaveBeenCalled();
  });

  it('stops tracking when the answer has no session or an ended one', async () => {
    answerAlerts(true);
    jest.mocked(api.startTrip).mockResolvedValueOnce({ session: null } as never);
    await beginTrip(client, 't1', TRIP, GPS);
    expect(controller.stopTracking).toHaveBeenCalledTimes(1);

    answerAlerts(true);
    jest.mocked(api.startTrip).mockResolvedValueOnce({ session: session({ endedAt: '2026-11-25T11:00:00.000Z' }) } as never);
    await beginTrip(client, 't1', TRIP, GPS);
    expect(controller.stopTracking).toHaveBeenCalledTimes(2);
    expect(controller.startTracking).not.toHaveBeenCalled();
  });
});

describe('finishTrip', () => {
  it('does not send a request when the completion is cancelled', async () => {
    answerAlerts(false);

    await expect(finishTrip(client, 't1', TRIP, GPS)).resolves.toBe(false);

    expect(api.completeTrip).not.toHaveBeenCalled();
  });

  it('starts tracking when the trip completed inside an open working_hours session', async () => {
    answerAlerts(true);
    jest.mocked(api.completeTrip).mockResolvedValueOnce({
      session: session({ mode: 'working_hours', tripId: null }),
    } as never);

    await finishTrip(client, 't1', TRIP, GPS);

    expect(api.completeTrip).toHaveBeenCalledWith('T1');
    expect(controller.startTracking).toHaveBeenCalledWith('t1', session({ mode: 'working_hours', tripId: null }), GPS);
    expect(controller.stopTracking).not.toHaveBeenCalled();
  });

  it('stops tracking when the session that comes back has ended', async () => {
    answerAlerts(true);
    jest.mocked(api.completeTrip).mockResolvedValueOnce({ session: session({ endedAt: '2026-11-25T11:00:00.000Z' }) } as never);

    await finishTrip(client, 't1', TRIP, GPS);

    expect(controller.stopTracking).toHaveBeenCalledTimes(1);
    expect(controller.startTracking).not.toHaveBeenCalled();
  });
});

describe('working hours', () => {
  it('beginWorkingHours opens the session on the chosen vehicle and starts tracking it', async () => {
    await expect(beginWorkingHours(client, 't1', 'v1', GPS)).resolves.toBe(true);

    expect(api.openWorkingHours).toHaveBeenCalledWith('v1', 'Phone');
    expect(controller.startTracking).toHaveBeenCalledTimes(1);
  });

  it('finishWorkingHours ends the session, then stops tracking', async () => {
    answerAlerts(true);

    await expect(finishWorkingHours(client, 't1', 'S1')).resolves.toBe(true);

    expect(api.endSession).toHaveBeenCalledWith('S1');
    expect(jest.mocked(api.endSession).mock.invocationCallOrder[0]!).toBeLessThan(
      jest.mocked(controller.stopTracking).mock.invocationCallOrder[0]!,
    );
  });

  it('finishWorkingHours keeps tracking running when the end is refused', async () => {
    answerAlerts(true);
    jest.mocked(api.endSession).mockRejectedValueOnce(new ApiError(409, 'Already ended', 'SESSION_ENDED'));

    await expect(finishWorkingHours(client, 't1', 'S1')).resolves.toBe(false);

    expect(controller.stopTracking).not.toHaveBeenCalled();
  });

  it('finishWorkingHours does nothing when the end is cancelled', async () => {
    answerAlerts(false);

    await expect(finishWorkingHours(client, 't1', 'S1')).resolves.toBe(false);

    expect(api.endSession).not.toHaveBeenCalled();
    expect(controller.stopTracking).not.toHaveBeenCalled();
  });
});

describe('continueHere', () => {
  it('takes the session over on this phone', async () => {
    const other = session({ id: 'S9' });

    await expect(continueHere(client, 't1', other, GPS)).resolves.toBe(true);

    expect(controller.takeOver).toHaveBeenCalledWith('t1', other, GPS);
  });
});

describe('failures', () => {
  it('shows the API message as an error toast and returns false', async () => {
    answerAlerts(true);
    jest.mocked(api.startTrip).mockRejectedValueOnce(new ApiError(400, 'Another trip is running', 'TRIP_RUNNING'));

    await expect(beginTrip(client, 't1', TRIP, GPS)).resolves.toBe(false);

    expect(showToast).toHaveBeenCalledWith('Another trip is running', 'error');
  });

  it('shows the conflict text for a 409', async () => {
    answerAlerts(true);
    jest.mocked(api.startTrip).mockRejectedValueOnce(new ApiError(409, 'Another trip is running', 'TRIP_RUNNING'));

    await expect(beginTrip(client, 't1', TRIP, GPS)).resolves.toBe(false);

    expect(showToast).toHaveBeenCalledWith('This changed on the server. Pull down to refresh, then try again.', 'error');
  });

  it('shows the generic failure text for a 500, not the server message', async () => {
    answerAlerts(true);
    jest.mocked(api.startTrip).mockRejectedValueOnce(new ApiError(500, 'boom'));

    await expect(beginTrip(client, 't1', TRIP, GPS)).resolves.toBe(false);

    expect(showToast).toHaveBeenCalledWith('Could not save. Try again.', 'error');
  });

  it('shows the offline text for a failure that is not an API error', async () => {
    answerAlerts(true);
    jest.mocked(api.startTrip).mockRejectedValueOnce(new TypeError('Network request failed'));

    await expect(beginTrip(client, 't1', TRIP, GPS)).resolves.toBe(false);

    expect(showToast).toHaveBeenCalledWith(OFFLINE, 'error');
  });

  it('invalidates the profile and trips queries after a success', async () => {
    const spy = jest.spyOn(client, 'invalidateQueries');
    answerAlerts(true);

    await beginTrip(client, 't1', TRIP, GPS);

    expect(spy).toHaveBeenCalledWith({ queryKey: driverMeKey('t1') });
    expect(spy).toHaveBeenCalledWith({ queryKey: driverTripsKey('t1') });
  });

  it('invalidates the profile and trips queries after a failure too', async () => {
    const spy = jest.spyOn(client, 'invalidateQueries');
    answerAlerts(true);
    jest.mocked(api.startTrip).mockRejectedValueOnce(new ApiError(500, 'boom'));

    await beginTrip(client, 't1', TRIP, GPS);

    expect(spy).toHaveBeenCalledWith({ queryKey: driverMeKey('t1') });
    expect(spy).toHaveBeenCalledWith({ queryKey: driverTripsKey('t1') });
  });
});
