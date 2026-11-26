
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
