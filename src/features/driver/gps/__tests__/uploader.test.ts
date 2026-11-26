declare const require: (name: string) => unknown;
type Storage = typeof import('@react-native-async-storage/async-storage').default;
type Api = typeof import('../../../../api/driver');
type Errors = typeof import('../../../../api/errors');
type Session = typeof import('../../../../auth/session');
type Tracking = typeof import('../record');
type Uploader = typeof import('../uploader');

jest.mock('../../../../api/driver', () => ({ sendLocations: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async () => undefined),
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const NOW = Date.parse('2026-11-25T10:00:00.000Z');
const OK = { accepted: 1, duplicates: 0, rejected: [], sessionOpen: true };
const MIN = 60_000;

let clock = NOW;
let AsyncStorage: Storage;
let api: Api;
let errors: Errors;
let session: Session;
let tracking: Tracking;
let uploader: Uploader;

function load() {
  jest.resetModules();
  AsyncStorage = require('@react-native-async-storage/async-storage') as Storage;
  api = require('../../../../api/driver') as Api;
  errors = require('../../../../api/errors') as Errors;
  session = require('../../../../auth/session') as Session;
  tracking = require('../record') as Tracking;
  uploader = require('../uploader') as Uploader;
}

const point = (sequence: number) => ({
  sourceEventId: `e${sequence}`,
  sequence,
  capturedAt: '2026-11-25T10:00:00.000Z',
  latitude: 1,
  longitude: 2,
});

/** Writes points straight into storage: `[tenant, session, sequence]`. */
const seed = (entries: [string, string, number][]) =>
  AsyncStorage.multiSet(entries.map(([t, s, seq]) => [`gpsq:${t}:${s}:${seq}`, JSON.stringify(point(seq))]));

const remaining = async () => (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('gpsq:')).sort();

const sendMock = () => jest.mocked(api.sendLocations);
/** Each request as `[sessionId, sequences]`. */
const sent = () => sendMock().mock.calls.map(([sessionId, points]) => [sessionId, points.map((p) => p.sequence)]);

/** The answer of every request: an error is thrown, anything else is returned as is. */
const answer = (value: unknown) => {
  if (value instanceof Error) sendMock().mockRejectedValue(value);
  else sendMock().mockResolvedValue(value as never);
};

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
  answer(OK);
});

afterEach(() => jest.restoreAllMocks());

describe('uploader: batches', () => {
  it('sends 250 points of one session as 100, 100, 50 in order, then the queue is empty', async () => {
    await seed(Array.from({ length: 250 }, (_, i) => ['t1', 's1', i + 1] as [string, string, number]));

    await uploader.flush();

    const calls = sent();
    expect(calls.map(([, seqs]) => (seqs as number[]).length)).toEqual([100, 100, 50]);
    expect((calls[0]![1] as number[])[0]).toBe(1);
    expect((calls[2]![1] as number[]).at(-1)).toBe(250);
    expect(await remaining()).toEqual([]);
    expect(tracking.getTracking().lastUploadAt).toBe(NOW);
  });

  it('never mixes two sessions in one request', async () => {
    await seed([
      ['t1', 's1', 1],
      ['t1', 's2', 2],
      ['t1', 's1', 3],
    ]);

    await uploader.flush();

    expect(sent()).toEqual([
      ['s1', [1, 3]],
      ['s2', [2]],
    ]);
  });

  it('removes the whole batch when a 200 rejects some entries; dropped stays the same', async () => {
    await seed([['t1', 's1', 1]]);
    answer({ ...OK, rejected: [{ sourceEventId: 'e1', reason: 'too old' }] });

    await uploader.flush();

    expect(await remaining()).toEqual([]);
    expect(tracking.getTracking().dropped).toBe(0);
  });
});

describe('uploader: retries and backoff', () => {
  // Factories: the error classes come from the module graph loaded per test.
  it.each<[string, () => unknown]>([
    ['a network error', () => new errors.ApiError(0, 'offline', 'NETWORK_ERROR')],
    ['a 429', () => new errors.ApiError(429, 'slow down', 'X')],
    ['a 500', () => new errors.ApiError(500, 'boom', 'X')],
    ['a non-API error', () => new SyntaxError('bad json')],
    ['a 200 with no body', () => undefined],
    ['a 200 with an empty object', () => ({})],
  ])('keeps the points on %s, drops nothing, and waits 5 s before the next try', async (_name, failure) => {
    await seed([['t1', 's1', 1]]);
    answer(failure());

    await uploader.flush();
    expect(sendMock()).toHaveBeenCalledTimes(1);
    expect(await remaining()).toHaveLength(1);
    expect(tracking.getTracking().dropped).toBe(0);

    await uploader.flush();
    expect(sendMock()).toHaveBeenCalledTimes(1);

    clock += 5_000;
    await uploader.flush();
    expect(sendMock()).toHaveBeenCalledTimes(2);
  });

  it('doubles the delay 5, 10, 20, 40, 80, 120, 120 s, and a success resets it to 5 s', async () => {
    await seed([['t1', 's1', 1]]);
    answer(new errors.ApiError(0, 'offline', 'NETWORK_ERROR'));
    await uploader.flush();

    let calls = 1;
    for (const seconds of [5, 10, 20, 40, 80, 120, 120]) {
      clock += seconds * 1000 - 1;
      await uploader.flush();
      expect(sendMock()).toHaveBeenCalledTimes(calls);
      clock += 1;
      await uploader.flush();
      calls += 1;
      expect(sendMock()).toHaveBeenCalledTimes(calls);
    }

    answer(OK);
    clock += 2 * 60_000;
    await uploader.flush();
    expect(await remaining()).toEqual([]);

    await seed([['t1', 's1', 2]]);
    answer(new errors.ApiError(0, 'offline', 'NETWORK_ERROR'));
    await uploader.flush();
    clock += 5_000;
    await uploader.flush();
    // The success, the failure after it, then the retry 5 s later (not 120 s).
    expect(sendMock()).toHaveBeenCalledTimes(calls + 3);
  });

  it('tries again when the clock was set back an hour after a failure', async () => {
    await seed([['t1', 's1', 1]]);
    answer(new errors.ApiError(0, 'offline', 'NETWORK_ERROR'));
    await uploader.flush();

    clock -= 60 * MIN;
    await uploader.flush();

    expect(sendMock()).toHaveBeenCalledTimes(2);
  });

  it.each([400, 404, 409, 413])(
    'drops a %i with an error code and sends the points behind it in the same run',
    async (status) => {
      await seed(Array.from({ length: 150 }, (_, i) => ['t1', 's1', i + 1] as [string, string, number]));
      sendMock().mockRejectedValueOnce(new errors.ApiError(status, 'refused', 'SOME_CODE'));
      sendMock().mockResolvedValue(OK);

      await uploader.flush();

      expect(tracking.getTracking().dropped).toBe(100);
      expect(sendMock()).toHaveBeenCalledTimes(2);
      expect((sent()[1]![1] as number[]).length).toBe(50);
      expect(await remaining()).toEqual([]);
    },
  );

  it('keeps a 408 (a timeout) even with an error code, and retries it later', async () => {
    await seed([['t1', 's1', 1]]);
    answer(new errors.ApiError(408, 'timed out', 'SOME_CODE'));

    await uploader.flush();
    expect(tracking.getTracking().dropped).toBe(0);
    expect(await remaining()).toHaveLength(1);

    answer(OK);
    clock += 5_000;
    await uploader.flush();
    expect(await remaining()).toEqual([]);
  });

  it.each([400, 404])('keeps a %i without an error code (a proxy page) and retries it later', async (status) => {
    await seed([['t1', 's1', 1]]);
    answer(new errors.ApiError(status, '<html>Not here</html>'));

    await uploader.flush();
    expect(tracking.getTracking().dropped).toBe(0);
    expect(await remaining()).toHaveLength(1);

    answer(OK);
    clock += 5_000;
    await uploader.flush();
    expect(await remaining()).toEqual([]);
  });

  it.each([401, 403])('pauses on a %i with an error code until uploads are resumed', async (status) => {
    await seed([
      ['t1', 's1', 1],
      ['t1', 's1', 2],
    ]);
    sendMock().mockRejectedValueOnce(new errors.ApiError(status, 'no', 'AUTH_CODE'));

    await uploader.flush();
    clock += 10 * MIN;
    await uploader.flush();
    expect(sendMock()).toHaveBeenCalledTimes(1);
    expect(await remaining()).toHaveLength(2);

    uploader.resumeUploads();
    answer(OK);
    await uploader.flush();
    expect(await remaining()).toEqual([]);
  });

  it('a 403 without an error code is only delayed, not paused', async () => {
    await seed([['t1', 's1', 1]]);
    answer(new errors.ApiError(403, '<html>Forbidden</html>'));

    await uploader.flush();
    answer(OK);
    clock += 5_000;
    await uploader.flush();

    expect(await remaining()).toEqual([]);
  });
});

describe('uploader: school and sign-in', () => {
  it('never sends the points of another school than the one selected', async () => {
    await seed([
      ['t2', 's9', 1],
      ['t1', 's1', 2],
    ]);

    await uploader.flush();

    expect(sent()).toEqual([['s1', [2]]]);
    expect(await remaining()).toEqual(['gpsq:t2:s9:1']);
  });

  it('sends nothing when signed out', async () => {
    await seed([['t1', 's1', 1]]);
    session.endSession();

    await uploader.flush();

    expect(sendMock()).not.toHaveBeenCalled();
  });

  it('sends nothing without a selected school', async () => {
    await seed([['t1', 's1', 1]]);
    signIn(null);

    await uploader.flush();

    expect(sendMock()).not.toHaveBeenCalled();
  });

  it('sends nothing when the school was switched while the points were being read', async () => {
    await seed([['t1', 's1', 1]]);
    const realMultiGet = jest.mocked(AsyncStorage.multiGet).getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    jest.mocked(AsyncStorage.multiGet).mockImplementationOnce(async (keys) => {
      await gate;
      return realMultiGet(keys);
    });

    const running = uploader.flush();
    while (jest.mocked(AsyncStorage.multiGet).mock.calls.length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    session.selectTenant('t2');
    release();
    await running;

    expect(sendMock()).not.toHaveBeenCalled();
  });
});

describe('uploader: single flight and closed sessions', () => {
  it('two flushes at once make one run; points queued during the run go in the same run', async () => {
    await seed([['t1', 's1', 1]]);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    sendMock().mockImplementationOnce(async () => {
      await gate;
      return OK;
    });

    const first = uploader.flush();
    const second = uploader.flush();
    expect(second).toBe(first);
    while (sendMock().mock.calls.length === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    await seed([['t1', 's1', 2]]);
    release();
    await first;

    expect(sent()).toEqual([
      ['s1', [1]],
      ['s1', [2]],
    ]);
  });

  it('calls the closed handler with the session id after its points are removed, and the rest still drains', async () => {
    await seed([
      ['t1', 's1', 1],
      ['t1', 's1', 2],
      ['t1', 's1', 3],
      ['t1', 's2', 4],
      ['t1', 's2', 5],
    ]);
    sendMock().mockResolvedValueOnce({ ...OK, sessionOpen: false });
    const seenAtClose: string[][] = [];
    const handler = jest.fn(async () => {
      seenAtClose.push(await remaining());
    });
    uploader.setSessionClosedHandler(handler);

    await uploader.flush();

    expect(handler).toHaveBeenCalledWith('s1');
    expect(seenAtClose[0]!.some((key) => key.startsWith('gpsq:t1:s1:'))).toBe(false);
    expect(sent().map(([id]) => id)).toEqual(['s1', 's2']);
    expect(await remaining()).toEqual([]);
  });
});

describe('uploader: storage failures and odd points', () => {
  it('never rejects when getAllKeys rejects, and the next flush works', async () => {
    await seed([['t1', 's1', 1]]);
    jest.mocked(AsyncStorage.getAllKeys).mockRejectedValueOnce(new Error('disk'));

    await expect(uploader.flush()).resolves.toBeUndefined();

    await uploader.flush();
    expect(sent()).toEqual([['s1', [1]]]);
  });

  it('removes a batch of only corrupt points and sends the next batch', async () => {
    await AsyncStorage.multiSet([
      ['gpsq:t1:s1:1', '{not json'],
      ['gpsq:t1:s1:2', '{also not'],
      ['gpsq:t1:s2:3', JSON.stringify(point(3))],
    ]);

    await uploader.flush();

    expect(sent()).toEqual([['s2', [3]]]);
    expect(await remaining()).toEqual([]);
  });
});
