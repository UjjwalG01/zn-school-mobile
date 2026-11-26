import type { TrackingRecord } from '../record';

declare const require: (name: string) => unknown;
type Storage = typeof import('@react-native-async-storage/async-storage').default;
type Queue = typeof import('../queue');
type Tracking = typeof import('../record');

const HOUR = 3_600_000;
const NOW = Date.parse('2026-11-25T10:00:00.000Z');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let clock = NOW;
let AsyncStorage: Storage;
let queue: Queue;
let tracking: Tracking;

/** A fresh module graph (sequence counter, record) and a fresh in-memory AsyncStorage. */
function load() {
  jest.resetModules();
  AsyncStorage = require('@react-native-async-storage/async-storage') as Storage;
  queue = require('../queue') as Queue;
  tracking = require('../record') as Tracking;
}

const rec = (over: Partial<TrackingRecord> = {}): TrackingRecord => ({
  tenantId: 't1',
  sessionId: 's1',
  tripId: null,
  mode: 'trip',
  expiresAt: new Date(NOW + 12 * HOUR).toISOString(),
  gps: { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 },
  on: true,
  ...over,
});

const reading = (latitude = 1, longitude = 2) => ({
  capturedAt: '2026-11-25T10:00:00.000Z',
  latitude,
  longitude,
  accuracyMeters: 5,
  speedMps: null,
  headingDeg: null,
});

const point = (sequence: number) => ({
  sourceEventId: `e${sequence}`,
  sequence,
  capturedAt: '2026-11-25T10:00:00.000Z',
  latitude: 1,
  longitude: 2,
});

const gpsKeys = async () => (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('gpsq:')).sort();

/** Writes points straight into storage: `[tenant, session, sequence]`. */
const seed = (entries: [string, string, number][]) =>
  AsyncStorage.multiSet(entries.map(([t, s, seq]) => [`gpsq:${t}:${s}:${seq}`, JSON.stringify(point(seq))]));

beforeEach(() => {
  clock = NOW;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  load();
});

afterEach(() => jest.restoreAllMocks());

describe('queue: enqueue', () => {
  it('does nothing without a record or with record.on=false', async () => {
    await queue.enqueue(reading());
    expect(await gpsKeys()).toEqual([]);

    await tracking.saveRecord(rec({ on: false }));
    await queue.enqueue(reading());
    expect(await gpsKeys()).toEqual([]);
    expect(tracking.getTracking().waiting).toBe(0);
  });

  it('stores one key per point with sourceEventId, sequence and the reading', async () => {
    await tracking.saveRecord(rec());
    await queue.enqueue(reading(27.7, 85.3));

    const keys = await gpsKeys();
    expect(keys).toHaveLength(1);
    const [key] = keys as [string];
    const sequence = Number(key.split(':')[3]);
    expect(key).toBe(`gpsq:t1:s1:${sequence}`);

    const stored = JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');
    expect(stored).toEqual({
      sourceEventId: expect.stringMatching(UUID),
      sequence,
      capturedAt: '2026-11-25T10:00:00.000Z',
      latitude: 27.7,
      longitude: 85.3,
      accuracyMeters: 5,
      speedMps: null,
      headingDeg: null,
    });
    expect(tracking.getTracking().waiting).toBe(1);
  });

  it('gives two enqueues in the same millisecond two increasing sequences, and a later module load a larger one', async () => {
    await tracking.saveRecord(rec());
    await queue.enqueue(reading());
    await queue.enqueue(reading());

    let keys = await gpsKeys();
    expect(keys).toHaveLength(2);
    const [first, second] = keys.map((key) => Number(key.split(':')[3]));
    expect(second).toBeGreaterThan(first as number);
    expect(tracking.getTracking().waiting).toBe(2);

    // A restart: a new module graph, a later clock, nothing stored in it yet.
    load();
    clock = NOW + 60_000;
    await tracking.saveRecord(rec());
    await queue.enqueue(reading());
    keys = await gpsKeys();
    const later = Number(keys[0]!.split(':')[3]);
    expect(later).toBeGreaterThan(second as number);
  });

  it('drops exactly the oldest point when 2000 are already queued', async () => {
    const base = NOW * 100;
    await seed(Array.from({ length: 2000 }, (_, i) => ['t1', 's1', base - 2000 + i] as [string, string, number]));
    await tracking.saveRecord(rec());

    await queue.enqueue(reading());

    const keys = await gpsKeys();
    expect(keys).toHaveLength(2000);
    expect(keys).not.toContain(`gpsq:t1:s1:${base - 2000}`);
    expect(keys).toContain(`gpsq:t1:s1:${base - 1999}`);
    expect(tracking.getTracking()).toMatchObject({ waiting: 2000, dropped: 1 });
  });

  it('drops a point older than 6 h at the next enqueue and counts it; a 5 h 59 min one stays', async () => {
    const oldKey = `gpsq:t1:s1:${(NOW - 6 * HOUR - 1000) * 100}`;
    const youngKey = `gpsq:t1:s1:${(NOW - (5 * HOUR + 59 * 60_000)) * 100}`;
    await seed([
      ['t1', 's1', (NOW - 6 * HOUR - 1000) * 100],
      ['t1', 's1', (NOW - (5 * HOUR + 59 * 60_000)) * 100],
    ]);
    await tracking.saveRecord(rec());

    await queue.enqueue(reading());

    const keys = await gpsKeys();
    expect(keys).not.toContain(oldKey);
    expect(keys).toContain(youngKey);
    expect(tracking.getTracking()).toMatchObject({ waiting: 2, dropped: 1 });
  });

  it('does nothing when setItem fails: counted as dropped, does not reject, the next enqueue works', async () => {
    await tracking.saveRecord(rec());
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('storage full'));

    await expect(queue.enqueue(reading())).resolves.toBeUndefined();
    expect(tracking.getTracking().dropped).toBe(1);
    expect(await gpsKeys()).toEqual([]);

    await queue.enqueue(reading());
    expect(await gpsKeys()).toHaveLength(1);
    expect(tracking.getTracking().waiting).toBe(1);
  });
});

describe('queue: nextBatch', () => {
  it('is null when nothing waits', async () => {
    expect(await queue.nextBatch('t1')).toBeNull();
  });

  it('returns only the given tenant', async () => {
    await seed([
      ['t1', 's1', 1],
      ['t2', 's9', 2],
    ]);
    const batch = await queue.nextBatch('t2');
    expect(batch?.sessionId).toBe('s9');
    expect(batch?.keys).toEqual(['gpsq:t2:s9:2']);
    expect(await queue.nextBatch('t3')).toBeNull();
  });

  it('takes the oldest session first and never mixes two sessions, even when interleaved', async () => {
    await seed([
      ['t1', 'a', 10],
      ['t1', 'b', 11],
      ['t1', 'a', 12],
      ['t1', 'b', 13],
    ]);
    const batch = await queue.nextBatch('t1');
    expect(batch?.sessionId).toBe('a');
    expect(batch?.keys).toEqual(['gpsq:t1:a:10', 'gpsq:t1:a:12']);
    expect(batch?.points.map((p) => p.sequence)).toEqual([10, 12]);
  });

  it('takes at most 100 points', async () => {
    await seed(Array.from({ length: 150 }, (_, i) => ['t1', 's1', i + 1] as [string, string, number]));
    const batch = await queue.nextBatch('t1');
    expect(batch?.keys).toHaveLength(100);
    expect(batch?.points).toHaveLength(100);
  });

  it('orders numerically, oldest first (9, 10, 100 and not as text)', async () => {
    await seed([
      ['t1', 's1', 100],
      ['t1', 's1', 9],
      ['t1', 's1', 10],
    ]);
    const batch = await queue.nextBatch('t1');
    expect(batch?.keys).toEqual(['gpsq:t1:s1:9', 'gpsq:t1:s1:10', 'gpsq:t1:s1:100']);
    expect(batch?.points.map((p) => p.sequence)).toEqual([9, 10, 100]);
  });

  it('lists a corrupt point in keys but not in points', async () => {
    await seed([['t1', 's1', 1]]);
    await AsyncStorage.setItem('gpsq:t1:s1:2', '{not json');

    const batch = await queue.nextBatch('t1');
    expect(batch?.keys).toEqual(['gpsq:t1:s1:1', 'gpsq:t1:s1:2']);
    expect(batch?.points.map((p) => p.sequence)).toEqual([1]);
  });
});

describe('queue: wipeQueue', () => {
  it('removes every gpsq key of every tenant and leaves other keys alone', async () => {
    await seed([
      ['t1', 's1', 1],
      ['t2', 's9', 2],
    ]);
    await AsyncStorage.setItem('zn-context', '{"tenantId":"t1"}');
    await AsyncStorage.setItem('zn-tracking', '{}');
    tracking.setTracking({ waiting: 2 });

    await queue.wipeQueue();

    expect(await gpsKeys()).toEqual([]);
    expect(await AsyncStorage.getItem('zn-context')).toBe('{"tenantId":"t1"}');
    expect(await AsyncStorage.getItem('zn-tracking')).toBe('{}');
    expect(tracking.getTracking().waiting).toBe(0);
  });

  it('leaves nothing behind for an enqueue that started before the wipe and was still writing', async () => {
    await tracking.saveRecord(rec());
    const realSetItem = jest.mocked(AsyncStorage.setItem).getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    jest.mocked(AsyncStorage.setItem).mockImplementationOnce(async (key, value) => {
      await gate;
      return realSetItem(key, value as string);
    });

    const pending = queue.enqueue(reading());
    const wiped = queue.wipeQueue();
    release();
    await Promise.all([pending, wiped]);

    expect(await gpsKeys()).toEqual([]);
    expect(tracking.getTracking().waiting).toBe(0);
  });

  it('an enqueue after the record was switched off leaves nothing', async () => {
    await tracking.saveRecord(rec({ on: false }));
    await queue.enqueue(reading());
    expect(await gpsKeys()).toEqual([]);
  });
});
