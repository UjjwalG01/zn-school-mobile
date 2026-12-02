import type { LocationObject } from 'expo-location';

import type { LocationPoint } from '../../../../api/driver';
import type { TrackingRecord } from '../record';

declare const require: (name: string) => unknown;
type Storage = typeof import('@react-native-async-storage/async-storage').default;
type Api = typeof import('../../../../api/driver');
type Session = typeof import('../../../../auth/session');
type TokenStore = typeof import('../../../../auth/tokenStore');
type Location = typeof import('expo-location');
type TaskManager = typeof import('expo-task-manager');
type Task = typeof import('../task');
type Tracking = typeof import('../record');

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, android: { accuracy: 'fine' } })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  startLocationUpdatesAsync: jest.fn(async () => undefined),
  stopLocationUpdatesAsync: jest.fn(async () => undefined),
  hasStartedLocationUpdatesAsync: jest.fn(async () => true),
}));
jest.mock('../../../../bootstrap', () => ({}));
jest.mock('../../../../api/driver', () => ({ sendLocations: jest.fn() }));

const mockSecure = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async (key: string, value: string) => void mockSecure.set(key, value)),
  getItemAsync: jest.fn(async (key: string) => mockSecure.get(key) ?? null),
  deleteItemAsync: jest.fn(async (key: string) => void mockSecure.delete(key)),
}));

const T0 = Date.parse('2026-11-25T10:00:00.000Z');
const EXPIRES = new Date(T0 + 12 * 3_600_000).toISOString();
const OK = { accepted: 1, duplicates: 0, rejected: [], sessionOpen: true };
const GPS = { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 };

let clock = T0;
let AsyncStorage: Storage;
let api: Api;
let session: Session;
let tokenStore: TokenStore;
let loc: Location;
let tm: TaskManager;
let task: Task;
let tracking: Tracking;

/** A fresh module graph per test: the task's `last` fix and the record start empty. */
function load() {
  jest.resetModules();
  AsyncStorage = require('@react-native-async-storage/async-storage') as Storage;
  api = require('../../../../api/driver') as Api;
  session = require('../../../../auth/session') as Session;
  tokenStore = require('../../../../auth/tokenStore') as TokenStore;
  loc = require('expo-location') as Location;
  tm = require('expo-task-manager') as TaskManager;
  task = require('../task') as Task;
  tracking = require('../record') as Tracking;
}

const rec = (over: Partial<TrackingRecord> = {}): TrackingRecord => ({
  tenantId: 't1',
  sessionId: 'S1',
  tripId: null,
  mode: 'trip',
  expiresAt: EXPIRES,
  gps: GPS,
  on: true,
  ...over,
});

/** A position fix as the OS reports it. Degrees; the defaults are Kathmandu. */
const fix = (
  timestamp: number,
  latitude = 27.7,
  longitude = 85.3,
  coords: Partial<LocationObject['coords']> = {},
): LocationObject =>
  ({
    timestamp,
    coords: { latitude, longitude, accuracy: 5, altitude: null, altitudeAccuracy: null, heading: 90, speed: 3, ...coords },
    mocked: false,
  }) as unknown as LocationObject;

/** Runs the task with fixes from the OS. */
const run = (...fixes: LocationObject[]) => task.onLocations({ data: { locations: fixes }, error: null });

/** Every position the phone sent, in order. */
const sent = (): LocationPoint[] => jest.mocked(api.sendLocations).mock.calls.flatMap(([, points]) => points);
const stopped = () => jest.mocked(loc.stopLocationUpdatesAsync).mock.calls.length;
const remaining = async () => (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('gpsq:'));

function signIn(tenantId = 't1') {
  session.resetSessionForTests();
  session.startSession();
  session.selectTenant(tenantId);
}

beforeEach(() => {
  clock = T0;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  mockSecure.clear();
  load();
  signIn('t1');
  jest.mocked(api.sendLocations).mockResolvedValue(OK);
});

afterEach(() => jest.restoreAllMocks());

describe('task: registration', () => {
  it("defines the task 'zn-driver-location' when the module loads", () => {
    expect(tm.defineTask).toHaveBeenCalledWith('zn-driver-location', expect.any(Function));
  });
});

describe('task: record off or missing', () => {
  it('stops the updates and queues nothing when the record is off', async () => {
    await tracking.saveRecord(rec({ on: false }));

    await run(fix(T0));

    expect(stopped()).toBe(1);
    expect(sent()).toEqual([]);
  });

  it('stops the updates and queues nothing when there is no record', async () => {
    await run(fix(T0));

    expect(stopped()).toBe(1);
    expect(sent()).toEqual([]);
  });
});

describe('task: thinning', () => {
  beforeEach(async () => {
    await tracking.saveRecord(rec());
  });

  it('keeps the first fix', async () => {
    await run(fix(T0));
    expect(sent()).toHaveLength(1);
  });

  it('does not keep a fix 10 s later that moved 5 m (the minimum is 25 m)', async () => {
    await run(fix(T0), fix(T0 + 10_000, 27.7 + 0.00004));
    expect(sent()).toHaveLength(1);
  });

  it('keeps a fix that moved 30 m', async () => {
    await run(fix(T0), fix(T0 + 10_000, 27.7 + 0.00027));
    expect(sent()).toHaveLength(2);
  });

  it('measures longitude at the latitude: at 60 degrees 30 m needs twice the longitude change', async () => {
    // 0.00027 degrees of longitude at 60 degrees north is about 15 m; 0.00054 is about 30 m.
    await run(fix(T0, 60, 10), fix(T0 + 10_000, 60, 10 + 0.00027));
    expect(sent()).toHaveLength(1);

    await run(fix(T0 + 20_000, 60, 10 + 0.00054));
    expect(sent()).toHaveLength(2);
  });

  it('keeps a standing bus after 30 s and not after 29 s', async () => {
    await run(fix(T0), fix(T0 + 29_000));
    expect(sent()).toHaveLength(1);

    await run(fix(T0 + 30_000));
    expect(sent()).toHaveLength(2);
  });

  it('measures the 30 s from the last KEPT fix', async () => {
    await run(fix(T0), fix(T0 + 29_000), fix(T0 + 31_000));
    expect(sent()).toHaveLength(2);
  });

  it('keeps a fix when the phone clock was set back a minute', async () => {
    await run(fix(T0), fix(T0 - 60_000));
    expect(sent()).toHaveLength(2);
  });

  it('keeps the first fix of a new session even when it is where the last one was', async () => {
    await run(fix(T0));
    await tracking.saveRecord(rec({ sessionId: 'S2' }));

    await run(fix(T0 + 1_000));

    expect(sent().map((p) => p.sequence)).toHaveLength(2);
    expect(sent()[1]!.capturedAt).toBe(new Date(T0 + 1_000).toISOString());
  });
});

describe('task: the problem on a new fix', () => {
  beforeEach(async () => {
    await tracking.saveRecord(rec());
  });

  it('a new fix keeps an existing clock problem (only an accepted upload clears it)', async () => {
    // A failed send: an accepted one would clear the clock problem (uploader), which is not what this checks.
    jest.mocked(api.sendLocations).mockRejectedValueOnce(new Error('offline'));
    tracking.setTracking({ problem: 'clock' });

    await run(fix(T0));

    expect(tracking.getTracking().problem).toBe('clock');
  });

  it('a new fix clears a permission problem', async () => {
    tracking.setTracking({ problem: 'permission' });

    await run(fix(T0));

    expect(tracking.getTracking().problem).toBeNull();
  });
});

describe('task: the point sent', () => {
  beforeEach(async () => {
    await tracking.saveRecord(rec());
  });

  it('maps the fix to the reading: capturedAt, position, accuracy, speed and heading', async () => {
    await run(fix(T0, 27.7, 85.3, { accuracy: 4.5, speed: 2.5, heading: 123 }));

    expect(sent()).toEqual([
      {
        sourceEventId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        sequence: expect.any(Number),
        capturedAt: new Date(T0).toISOString(),
        latitude: 27.7,
        longitude: 85.3,
        accuracyMeters: 4.5,
        speedMps: 2.5,
        headingDeg: 123,
      },
    ]);
  });

  it('passes missing accuracy, speed and heading through as null', async () => {
    await run(fix(T0, 27.7, 85.3, { accuracy: null, speed: null, heading: null }));

    expect(sent()[0]).toMatchObject({ accuracyMeters: null, speedMps: null, headingDeg: null });
  });
});

describe('task: the end of the session', () => {
  it('a fix after expiresAt is not queued and stops the capture', async () => {
    await tracking.saveRecord(rec({ expiresAt: new Date(T0 + 60_000).toISOString() }));

    await run(fix(T0 + 60_001));

    expect(sent()).toEqual([]);
    expect(stopped()).toBe(1);
    expect((await AsyncStorage.getItem('zn-tracking')) ?? '').toContain('"on":false');
  });

  it('a fix exactly at expiresAt is queued', async () => {
    await tracking.saveRecord(rec({ expiresAt: new Date(T0 + 60_000).toISOString() }));

    await run(fix(T0 + 60_000));

    expect(sent()).toHaveLength(1);
    expect(stopped()).toBe(0);
  });
});

describe('task: the phone is booting', () => {
  it('restores the session and uploads the points when the phone started without the app', async () => {
    await tokenStore.saveTokens({ accessToken: 'a1', refreshToken: 'r1' });
    await AsyncStorage.setItem('zn-context', JSON.stringify({ tenantId: 't1', shell: 'driver' }));
    session.resetSessionForTests();
    expect(session.getSession().status).toBe('booting');
    const restore = jest.spyOn(session, 'restoreSession');
    await tracking.saveRecord(rec());

    await run(fix(T0));

    expect(restore).toHaveBeenCalledTimes(1);
    expect(session.getSession()).toMatchObject({ status: 'signed-in', tenantId: 't1' });
    expect(sent()).toHaveLength(1);
  });

  it('does not restore when the session is already signed in', async () => {
    await tracking.saveRecord(rec());
    const restore = jest.spyOn(session, 'restoreSession');

    await run(fix(T0));

    expect(restore).not.toHaveBeenCalled();
  });
});

describe('task: errors and fixes without locations', () => {
  beforeEach(async () => {
    await tracking.saveRecord(rec());
  });

  it('an OS error sets the problem to failed and queues nothing; a good fix clears it', async () => {
    await task.onLocations({ data: {}, error: { message: 'no provider', code: 1 } } as never);

    expect(tracking.getTracking().problem).toBe('failed');
    expect(sent()).toEqual([]);
    expect(await remaining()).toEqual([]);

    await run(fix(T0));

    expect(tracking.getTracking().problem).toBeNull();
    expect(sent()).toHaveLength(1);
  });

  it('data without locations does not throw', async () => {
    await expect(task.onLocations({ data: {}, error: null })).resolves.toBeUndefined();
    expect(sent()).toEqual([]);
  });
});
