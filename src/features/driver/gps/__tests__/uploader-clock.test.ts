import AsyncStorage from '@react-native-async-storage/async-storage';

import { sendLocations } from '../../../../api/driver';
import { resetSessionForTests, selectTenant, startSession } from '../../../../auth/session';
import { getTracking, resetTrackingForTests, setTracking } from '../record';
import { flush, resetUploaderForTests } from '../uploader';

jest.mock('../../../../api/driver', () => ({ sendLocations: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async () => undefined),
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const point = {
  sourceEventId: 'e1',
  sequence: 1,
  capturedAt: '2026-11-25T10:00:00.000Z',
  latitude: 1,
  longitude: 2,
};

const answer = (rejected: { sequence: number; reason: string }[]) =>
  jest.mocked(sendLocations).mockResolvedValue({ accepted: 0, duplicates: 0, rejected, sessionOpen: true } as never);

beforeEach(async () => {
  await AsyncStorage.clear();
  resetTrackingForTests();
  resetUploaderForTests();
  resetSessionForTests();
  startSession();
  selectTenant('t1');
  await AsyncStorage.setItem('gpsq:t1:S1:1', JSON.stringify(point));
});

afterEach(() => jest.clearAllMocks());

describe('uploader: the phone clock', () => {
  it('a point the server refuses as "future" sets the clock problem', async () => {
    answer([{ sequence: 1, reason: 'future' }]);

    await flush();

    expect(getTracking().problem).toBe('clock');
    expect(getTracking().lastUploadAt).not.toBeNull();
  });

  it('another refusal does not set the clock problem', async () => {
    answer([{ sequence: 1, reason: 'stale' }]);

    await flush();

    expect(getTracking().problem).toBeNull();
  });

  it('an accepted batch without a "future" refusal clears an existing clock problem', async () => {
    setTracking({ problem: 'clock' });
    answer([]);

    await flush();

    expect(getTracking().problem).toBeNull();
  });

  it('an accepted batch without a "future" refusal leaves another problem alone', async () => {
    setTracking({ problem: 'permission' });
    answer([]);

    await flush();

    expect(getTracking().problem).toBe('permission');
  });
});
