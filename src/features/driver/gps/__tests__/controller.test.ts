import type { DriverMe, DriverSession, LocationPoint } from '../../../../api/driver';
import type { TrackingRecord } from '../record';

declare const require: (name: string) => unknown;
type Storage = typeof import('@react-native-async-storage/async-storage').default;
type Api = typeof import('../../../../api/driver');
type Errors = typeof import('../../../../api/errors');
type Location = typeof import('expo-location');
type Session = typeof import('../../../../auth/session');
type Controller = typeof import('../controller');
type Tracking = typeof import('../record');
type Uploader = typeof import('../uploader');

jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, android: { accuracy: 'fine' } })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  startLocationUpdatesAsync: jest.fn(async () => undefined),
  stopLocationUpdatesAsync: jest.fn(async () => undefined),
  hasStartedLocationUpdatesAsync: jest.fn(async () => true),
}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { deviceName: 'P'.repeat(100) } }));
jest.mock('../../../../api/driver', () => ({ sendLocations: jest.fn(), resumeSession: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async () => undefined),
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const NOW = Date.parse('2026-11-25T10:00:00.000Z');
const EXPIRES = '2026-11-25T22:00:00.000Z';
const TASK = 'zn-driver-location';
const OK = { accepted: 1, duplicates: 0, rejected: [], sessionOpen: true };
const GPS = { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 };

let clock = NOW;
let AsyncStorage: Storage;
let loc: Location;
let api: Api;
let errors: Errors;
let session: Session;
let controller: Controller;
let tracking: Tracking;
let uploader: Uploader;

/** A fresh module graph, so the phone's clock at load is `clock`. */
function load() {
  jest.resetModules();
  AsyncStorage = require('@react-native-async-storage/async-storage') as Storage;
  loc = require('expo-location') as Location;
  api = require('../../../../api/driver') as Api;
  errors = require('../../../../api/errors') as Errors;
  session = require('../../../../auth/session') as Session;
  controller = require('../controller') as Controller;
  tracking = require('../record') as Tracking;
  uploader = require('../uploader') as Uploader;
}

const sess = (id: string, tripId: string | null = null, mode: DriverSession['mode'] = 'trip'): DriverSession => ({
  id,
  mode,
  vehicleId: 'v1',
  tripId,
  deviceLabel: null,
  startedAt: '2026-11-25T10:00:00.000Z',
  expiresAt: EXPIRES,
  endedAt: null,
  endReason: null,
  lastCapturedAt: null,
  lastReceivedAt: null,
});

const me = (openSession: DriverSession | null): DriverMe => ({
  driver: { id: 'd1', fullName: 'Ram Thapa', staffCode: 'DRV-01', ineligibleReason: null },
  today: '2026-11-25',
  modes: { trip: true, workingHours: true },
  gps: GPS,
  workingHoursMaxMinutes: 480,
  vehicles: [],
  openSession,
});

const point = (sequence: number): LocationPoint => ({
  sourceEventId: `e${sequence}`,
  sequence,
  capturedAt: '2026-11-25T10:00:00.000Z',
  latitude: 1,
  longitude: 2,
});

const started = () => jest.mocked(loc.startLocationUpdatesAsync).mock.calls.length;
const stopped = () => jest.mocked(loc.stopLocationUpdatesAsync).mock.calls.length;
const stored = async (): Promise<TrackingRecord | null> => JSON.parse((await AsyncStorage.getItem('zn-tracking')) ?? 'null');
const gpsKeys = async () => (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('gpsq:')).sort();

function signIn(tenantId: string | null = 't1') {
  session.resetSessionForTests();
  session.startSession();
  if (tenantId) session.selectTenant(tenantId);
}

beforeEach(() => {
  clock = NOW;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  load();
  signIn('t1');
  jest.mocked(api.sendLocations).mockResolvedValue(OK);
});

afterEach(() => jest.restoreAllMocks());

describe('controller: start', () => {
  it('saves the record on, starts the updates with the school rules and returns no problem', async () => {
    const problem = await controller.startTracking('t1', sess('S1', 'TRIP1'), GPS);

    expect(problem).toBeNull();
    expect(await stored()).toEqual({
      tenantId: 't1',
      sessionId: 'S1',
      tripId: 'TRIP1',
      mode: 'trip',
      expiresAt: EXPIRES,
      gps: GPS,
      on: true,
      dropped: 0,
    });
    expect(loc.startLocationUpdatesAsync).toHaveBeenCalledTimes(1);
    const [task, options] = jest.mocked(loc.startLocationUpdatesAsync).mock.calls[0]!;
    expect(task).toBe(TASK);
    expect(options).toMatchObject({
      accuracy: 4,
      timeInterval: 20_000,
      distanceInterval: 0,
      foregroundService: { killServiceOnDestroy: true },
    });
    const service = options!.foregroundService!;
    expect(service.notificationTitle.length).toBeGreaterThan(0);
    expect(service.notificationBody.length).toBeGreaterThan(0);
    expect(tracking.getTracking().problem).toBeNull();
  });

  it.each([
    ['permission', () => jest.mocked(loc.getForegroundPermissionsAsync).mockResolvedValueOnce({ granted: false } as never)],
    [
      'precise-off',
      () => jest.mocked(loc.getForegroundPermissionsAsync).mockResolvedValueOnce({ granted: true, android: { accuracy: 'coarse' } } as never),
    ],
    ['services-off', () => jest.mocked(loc.hasServicesEnabledAsync).mockResolvedValueOnce(false)],
    ['failed', () => jest.mocked(loc.startLocationUpdatesAsync).mockRejectedValueOnce(new Error('native'))],
  ])('reports the %s problem, keeps the record on and does not run the updates', async (problem, arrange) => {
    arrange();

    await expect(controller.startTracking('t1', sess('S1'), GPS)).resolves.toBe(problem);

    expect(tracking.getTracking().problem).toBe(problem);
    expect((await stored())?.on).toBe(true);
    if (problem !== 'failed') expect(started()).toBe(0);
  });
});

describe('controller: stop', () => {
  it('switches the record off, persists it and stops the updates only when they run', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    await controller.stopTracking();

    expect((await stored())?.on).toBe(false);
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(TASK);
  });

  it('does not call the native stop when no updates run', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    jest.mocked(loc.hasStartedLocationUpdatesAsync).mockResolvedValueOnce(false);

    await controller.stopTracking();

    expect(stopped()).toBe(0);
    expect((await stored())?.on).toBe(false);
  });

  it('does not reject when the native stop rejects', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    jest.mocked(loc.stopLocationUpdatesAsync).mockRejectedValueOnce(new Error('native'));

    await expect(controller.stopTracking()).resolves.toBeUndefined();
    expect((await stored())?.on).toBe(false);
  });

  it('does not reject when AsyncStorage.getItem rejects', async () => {
    load();
    signIn('t1');
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));

    await expect(controller.stopTracking()).resolves.toBeUndefined();
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(TASK);
  });

  it('sends the points still waiting after the stop', async () => {
    await AsyncStorage.multiSet([['gpsq:t1:S1:1', JSON.stringify(point(1))]]);
    await controller.startTracking('t1', sess('S1'), GPS);

    await controller.stopTracking();
    await uploader.flush();

    expect(api.sendLocations).toHaveBeenCalledWith('S1', [point(1)]);
    expect(await gpsKeys()).toEqual([]);
  });
});

describe('controller: follow the server (followMe)', () => {
  it('(a) starts again for the same session id after a stop', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    await controller.stopTracking();

    await controller.followMe('t1', me(sess('S1')), clock);

    expect(started()).toBe(2);
    expect(await stored()).toMatchObject({ sessionId: 'S1', on: true });
  });

  it('(b) starts with the new session id when the trip is the same', async () => {
    await controller.startTracking('t1', sess('S1', 'TRIP1'), GPS);
    await controller.stopTracking();

    await controller.followMe('t1', me(sess('S2', 'TRIP1')), clock);

    expect(await stored()).toMatchObject({ sessionId: 'S2', tripId: 'TRIP1', on: true });
    expect(started()).toBe(2);
  });

  it('(c) leaves another session of this driver alone: it stops own capture and reports the other', async () => {
    await controller.startTracking('t1', sess('S1', 'TRIP1'), GPS);

    await controller.followMe('t1', me(sess('S9', 'TRIP9')), clock);

    expect((await stored())?.on).toBe(false);
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(TASK);
    expect(started()).toBe(1);
    expect(tracking.getTracking().elsewhere?.id).toBe('S9');
  });

  it.each([
    ['an open session that is null', () => me(null)],
    ['no driver profile (me null)', () => null],
  ])('(d) stops and clears "elsewhere" for %s', async (_name, profile) => {
    await controller.startTracking('t1', sess('S1'), GPS);

    await controller.followMe('t1', profile(), clock);

    expect((await stored())?.on).toBe(false);
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(TASK);
    expect(tracking.getTracking().elsewhere).toBeNull();
  });

  it('(e) a working-hours session with no trip never matches a record with no trip', async () => {
    await controller.startTracking('t1', sess('S1', null), GPS);

    await controller.followMe('t1', me(sess('S2', null, 'working_hours')), clock);

    expect(started()).toBe(1);
    expect((await stored())?.on).toBe(false);
    expect(tracking.getTracking().elsewhere?.id).toBe('S2');
  });

  it('(f) ignores an answer asked for before the last start', async () => {
    clock = NOW + 1000;
    await controller.startTracking('t1', sess('S1'), GPS);

    await controller.followMe('t1', me(sess('S2')), NOW + 500);

    expect(await stored()).toMatchObject({ sessionId: 'S1', on: true });
    expect(stopped()).toBe(0);
  });

  it('(f) ignores an answer asked for before the last stop', async () => {
    clock = NOW + 1000;
    await controller.startTracking('t1', sess('S1'), GPS);
    await controller.stopTracking();
    clock = NOW + 1500;

    await controller.followMe('t1', me(sess('S1')), NOW + 500);

    expect((await stored())?.on).toBe(false);
    expect(started()).toBe(1);
  });

  it('(g) ignores an answer for another selected school', async () => {
    session.selectTenant('t2');

    await controller.followMe('t1', me(sess('S1')), clock);

    expect(started()).toBe(0);
    expect(await stored()).toBeNull();
  });

  it('(g) ignores an answer when signed out', async () => {
    session.endSession();

    await controller.followMe('t1', me(sess('S1')), clock);

    expect(started()).toBe(0);
    expect(await stored()).toBeNull();
  });

  it("(h) neither starts nor stops a record of another school", async () => {
    await tracking.saveRecord({
      tenantId: 't2',
      sessionId: 'S1',
      tripId: null,
      mode: 'trip',
      expiresAt: EXPIRES,
      gps: GPS,
      on: true,
    });

    await controller.followMe('t1', me(null), clock);
    await controller.followMe('t1', me(sess('S1')), clock);

    expect(stopped()).toBe(0);
    expect(started()).toBe(0);
    expect(await stored()).toMatchObject({ tenantId: 't2', on: true });
  });

  it('(i) never rejects when the record cannot be read', async () => {
    load();
    signIn('t1');
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));

    await expect(controller.followMe('t1', me(sess('S1')), clock)).resolves.toBeUndefined();
  });

  it('(i) never rejects when the native start rejects', async () => {
    // A record of this session must exist first, or the open session is only "elsewhere".
    await controller.startTracking('t1', sess('S1'), GPS);
    await controller.stopTracking();
    jest.mocked(loc.startLocationUpdatesAsync).mockRejectedValueOnce(new Error('native'));

    await expect(controller.followMe('t1', me(sess('S1')), clock)).resolves.toBeUndefined();
    expect(tracking.getTracking().problem).toBe('failed');
  });

  it('(i) never rejects when the native stop rejects', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    jest.mocked(loc.stopLocationUpdatesAsync).mockRejectedValueOnce(new Error('native'));

    await expect(controller.followMe('t1', me(null), clock)).resolves.toBeUndefined();
  });

  it('(j) a paused uploader sends again after the app is opened', async () => {
    await AsyncStorage.multiSet([['gpsq:t1:S1:1', JSON.stringify(point(1))]]);
    jest.mocked(api.sendLocations).mockRejectedValueOnce(
      new errors.ApiError(401, 'no', 'AUTH_CODE'),
    );
    await uploader.flush();
    expect(api.sendLocations).toHaveBeenCalledTimes(1);

    await controller.followMe('t1', me(null), clock);
    await uploader.flush();

    expect(api.sendLocations).toHaveBeenCalledTimes(2);
    expect(await gpsKeys()).toEqual([]);
  });
});

describe('controller: trip id and take over', () => {
  it('keeps the record trip when the same session comes back without one', async () => {
    await controller.startTracking('t1', sess('S1', 'TRIP1'), GPS);
    await controller.stopTracking();

    await controller.startTracking('t1', sess('S1', null), GPS);

    expect((await stored())?.tripId).toBe('TRIP1');
  });

  it('drops the record trip for a different session', async () => {
    await controller.startTracking('t1', sess('S1', 'TRIP1'), GPS);
    await controller.stopTracking();

    await controller.startTracking('t1', sess('S2', null), GPS);

    expect((await stored())?.tripId).toBeNull();
  });

  it('takes over with resumeSession (name cut to 80) and starts with its answer', async () => {
    jest.mocked(api.resumeSession).mockResolvedValueOnce(sess('S7', 'TRIP7'));

    await expect(controller.takeOver('t1', sess('S7'), GPS)).resolves.toBeNull();

    expect(api.resumeSession).toHaveBeenCalledWith('S7', 'P'.repeat(80));
    expect(await stored()).toMatchObject({ sessionId: 'S7', tripId: 'TRIP7', on: true });
    expect(started()).toBe(1);
  });

  it('starts nothing when resumeSession rejects', async () => {
    jest.mocked(api.resumeSession).mockRejectedValueOnce(new Error('nope'));

    await expect(controller.takeOver('t1', sess('S7'), GPS)).rejects.toThrow('nope');

    expect(started()).toBe(0);
    expect(await stored()).toBeNull();
  });
});

describe('controller: leaveTracking', () => {
  it('with wipe: stops, removes the record from disk and empties the queue', async () => {
    await AsyncStorage.multiSet([['gpsq:t1:S1:1', JSON.stringify(point(1))]]);
    await controller.startTracking('t1', sess('S1'), GPS);

    await controller.leaveTracking(true);

    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(TASK);
    expect(await AsyncStorage.getItem('zn-tracking')).toBeNull();
    expect(await gpsKeys()).toEqual([]);
  });

  it('without wipe: stops, keeps the record off and keeps the queue', async () => {
    await AsyncStorage.multiSet([['gpsq:t1:S1:1', JSON.stringify(point(1))]]);
    await controller.startTracking('t1', sess('S1'), GPS);

    await controller.leaveTracking(false);

    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(TASK);
    expect(await stored()).toMatchObject({ sessionId: 'S1', on: false });
    expect(await gpsKeys()).toEqual(['gpsq:t1:S1:1']);
  });
});

describe('controller: the server closes a session', () => {
  it('stops the capture of the current session', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    await AsyncStorage.multiSet([['gpsq:t1:S1:1', JSON.stringify(point(1))]]);
    jest.mocked(api.sendLocations).mockResolvedValueOnce({ ...OK, sessionOpen: false });

    await uploader.flush();

    expect((await stored())?.on).toBe(false);
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(TASK);
  });

  it('keeps capturing when another session is closed', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    await AsyncStorage.multiSet([['gpsq:t1:S9:1', JSON.stringify(point(1))]]);
    jest.mocked(api.sendLocations).mockResolvedValueOnce({ ...OK, sessionOpen: false });

    await uploader.flush();

    expect((await stored())?.on).toBe(true);
    expect(stopped()).toBe(0);
  });
});

/** Polls (no fake timers, so no frozen-clock trouble) until `count()` is non-zero, at most ~200 ms. */
async function waitForCalls(count: () => number) {
  for (let i = 0; i < 200 && count() === 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 1));
}

describe('controller: the clock of the last change, the other school, and who flushes', () => {
  it('a stop sets the clock: an answer asked before that stop is ignored', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    clock = NOW + 2000;
    await controller.stopTracking();

    await controller.followMe('t1', me(sess('S1')), NOW + 1000);

    expect((await stored())?.on).toBe(false);
    expect(started()).toBe(1);
  });

  it('for t1 while t2 is selected, a matching stored record of t1 is neither started nor stopped', async () => {
    const recordOf = (on: boolean) => ({
      tenantId: 't1',
      sessionId: 'S1',
      tripId: null,
      mode: 'trip' as const,
      expiresAt: EXPIRES,
      gps: GPS,
      on,
    });
    await tracking.saveRecord(recordOf(false));
    session.selectTenant('t2');

    await controller.followMe('t1', me(sess('S1')), clock);

    expect(started()).toBe(0);
    expect(stopped()).toBe(0);
    expect(await stored()).toMatchObject({ tenantId: 't1', sessionId: 'S1', on: false });

    await tracking.saveRecord(recordOf(true));
    await controller.followMe('t1', me(null), clock);

    expect(stopped()).toBe(0);
    expect(await stored()).toMatchObject({ tenantId: 't1', on: true });
  });

  it('a take over clears "elsewhere"', async () => {
    await controller.followMe('t1', me(sess('S9')), clock);
    expect(tracking.getTracking().elsewhere?.id).toBe('S9');
    jest.mocked(api.resumeSession).mockResolvedValueOnce(sess('S9'));

    await controller.takeOver('t1', sess('S9'), GPS);

    expect(tracking.getTracking().elsewhere).toBeNull();
    expect(started()).toBe(1);
  });

  it('followMe itself sends the points waiting (the test does not flush)', async () => {
    await AsyncStorage.multiSet([['gpsq:t1:S1:1', JSON.stringify(point(1))]]);

    await controller.followMe('t1', me(null), clock);
    await waitForCalls(() => jest.mocked(api.sendLocations).mock.calls.length);

    expect(api.sendLocations).toHaveBeenCalledWith('S1', [point(1)]);
  });

  it('stopTracking itself sends the points waiting (the test does not flush)', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    await AsyncStorage.multiSet([['gpsq:t1:S1:1', JSON.stringify(point(1))]]);

    await controller.stopTracking();
    await waitForCalls(() => jest.mocked(api.sendLocations).mock.calls.length);

    expect(api.sendLocations).toHaveBeenCalledWith('S1', [point(1)]);
  });
});

describe('controller: the lost count of a session (dropped)', () => {
  it('the same session keeps its count when it is followed again', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    tracking.countDropped(5);

    await controller.followMe('t1', me(sess('S1')), clock);

    expect(tracking.getTracking().dropped).toBe(5);
    expect(await stored()).toMatchObject({ sessionId: 'S1', on: true, dropped: 5 });
  });

  it('another session starts at 0', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    tracking.countDropped(5);

    await controller.startTracking('t1', sess('S2'), GPS);

    expect(tracking.getTracking().dropped).toBe(0);
    expect(await stored()).toMatchObject({ sessionId: 'S2', on: true, dropped: 0 });
  });

  it('stopping resets the count and stores the record off', async () => {
    await controller.startTracking('t1', sess('S1'), GPS);
    tracking.countDropped(5);

    await controller.stopTracking();

    expect(tracking.getTracking().dropped).toBe(0);
    expect(await stored()).toMatchObject({ sessionId: 'S1', on: false, dropped: 0 });
  });
});

describe('controller: back to back calls and the stored record', () => {
  it('start then stop ends "off"', async () => {
    await Promise.all([controller.startTracking('t1', sess('S1'), GPS), controller.stopTracking()]);

    expect((await stored())?.on).toBe(false);
  });

  it('stop then start ends "on"', async () => {
    await Promise.all([controller.stopTracking(), controller.startTracking('t1', sess('S1'), GPS)]);

    expect((await stored())?.on).toBe(true);
  });

  it('the stored record survives a restart; corrupt JSON reads as nothing', async () => {
    await controller.startTracking('t1', sess('S1', 'TRIP1'), GPS);
    const raw = await AsyncStorage.getItem('zn-tracking');

    // The restart: a new module graph; the disk (the storage value) is carried over.
    load();
    await AsyncStorage.setItem('zn-tracking', raw!);
    expect(await tracking.loadRecord()).toMatchObject({ sessionId: 'S1', tripId: 'TRIP1', on: true });

    load();
    await AsyncStorage.setItem('zn-tracking', '{not json');
    expect(await tracking.loadRecord()).toBeNull();
  });
});
