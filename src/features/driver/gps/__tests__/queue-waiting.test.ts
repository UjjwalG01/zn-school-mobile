import AsyncStorage from '@react-native-async-storage/async-storage';

import { resetTrackingForTests, getTracking } from '../record';
import { countWaiting } from '../queue';

beforeEach(async () => {
  await AsyncStorage.clear();
  resetTrackingForTests();
});

describe('queue: countWaiting', () => {
  it('sets the waiting count to the points stored on the phone', async () => {
    await AsyncStorage.multiSet([
      ['gpsq:t1:S1:1', '{}'],
      ['gpsq:t1:S1:2', '{}'],
      ['zn-tracking', '{}'],
    ]);

    await countWaiting();

    expect(getTracking().waiting).toBe(2);
  });

  it('sets the waiting count to 0 when nothing is stored', async () => {
    await countWaiting();

    expect(getTracking().waiting).toBe(0);
  });
});
