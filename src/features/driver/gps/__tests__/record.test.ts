
import type { TrackingRecord } from '../record';

declare const require: (name: string) => unknown;

type Storage = typeof import('@react-native-async-storage/async-storage').default;
type Tracking = typeof import('../record');

const GPS = { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 };

let AsyncStorage: Storage;
let tracking: Tracking;

/** A fresh module graph and a fresh storage: nothing is loaded yet. */
function load() {
  jest.resetModules();
  AsyncStorage = require('@react-native-async-storage/async-storage') as Storage;
  tracking = require('../record') as Tracking;
}

const rec = (sessionId: string): TrackingRecord => ({
  tenantId: 't1',
  sessionId,
  tripId: null,
  mode: 'trip',
  expiresAt: '2026-11-25T22:00:00.000Z',
  gps: GPS,
  on: true,
});

beforeEach(() => load());

afterEach(() => jest.restoreAllMocks());

describe('record: loading and saving', () => {
  it('a save made while loadRecord is still reading the disk wins over the old value', async () => {
    await AsyncStorage.setItem('zn-tracking', JSON.stringify(rec('OLD')));
    const realGetItem = jest.mocked(AsyncStorage.getItem).getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The read happens before the save; only the answer is held back.
    jest.mocked(AsyncStorage.getItem).mockImplementationOnce(async (key) => {
      const value = await realGetItem(key);
      await gate;
      return value;
    });

    const pending = tracking.loadRecord();
    await tracking.saveRecord(rec('NEW'));
    release();
    await pending;

    expect(await tracking.loadRecord()).toMatchObject({ sessionId: 'NEW' });
  });

  it('saveRecord marks the record as read: a failed disk write keeps the new value over the old disk one', async () => {
    await AsyncStorage.setItem('zn-tracking', JSON.stringify(rec('OLD')));
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('storage full'));

    await expect(tracking.saveRecord(rec('NEW'))).resolves.toBeUndefined();

    expect(await tracking.loadRecord()).toMatchObject({ sessionId: 'NEW' });
  });
});

describe('record: the lost count (dropped)', () => {
  // Let the un-awaited save of countDropped reach the storage.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('countDropped with a record persists dropped under zn-tracking and sets status.dropped', async () => {
    await tracking.saveRecord(rec('S1'));

    tracking.countDropped(3);
    await settle();

    expect(tracking.getTracking().dropped).toBe(3);
    expect(JSON.parse((await AsyncStorage.getItem('zn-tracking')) ?? 'null')).toMatchObject({ sessionId: 'S1', dropped: 3 });
  });

  it('after a restart, loadRecord brings the stored count back', async () => {
    await tracking.saveRecord(rec('S1'));
    tracking.countDropped(3);
    await settle();

    // The restart: the in-memory state is gone, the storage is not.
    tracking.resetTrackingForTests();
    await tracking.loadRecord();

    expect(tracking.getTracking().dropped).toBe(3);
  });

  it('countDropped with no record changes memory only and writes nothing', async () => {
    const writesBefore = jest.mocked(AsyncStorage.setItem).mock.calls.length;

    tracking.countDropped(2);
    await settle();

    expect(tracking.getTracking().dropped).toBe(2);
    expect(jest.mocked(AsyncStorage.setItem).mock.calls.length).toBe(writesBefore);
    expect(await AsyncStorage.getItem('zn-tracking')).toBeNull();
  });
});
