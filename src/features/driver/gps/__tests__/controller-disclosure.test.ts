import AsyncStorage from '@react-native-async-storage/async-storage';

import { resetSessionForTests, selectTenant, startSession } from '../../../../auth/session';
import { DISCLOSURE_KEY, leaveTracking } from '../controller';
import { resetTrackingForTests } from '../record';

jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, android: { accuracy: 'fine' } })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  startLocationUpdatesAsync: jest.fn(async () => undefined),
  stopLocationUpdatesAsync: jest.fn(async () => undefined),
  hasStartedLocationUpdatesAsync: jest.fn(async () => false),
}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { deviceName: 'Phone' } }));
jest.mock('../../../../api/driver', () => ({ sendLocations: jest.fn(), resumeSession: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async () => undefined),
  getItemAsync: jest.fn(async () => null),
  deleteItemAsync: jest.fn(async () => undefined),
}));

beforeEach(async () => {
  await AsyncStorage.clear();
  resetTrackingForTests();
  resetSessionForTests();
  startSession();
  selectTenant('t1');
  await AsyncStorage.setItem(DISCLOSURE_KEY, 'yes');
});

describe('controller: the disclosure follows the person who signs out', () => {
  it('leaveTracking(true) (a sign-out by the person) removes the disclosure', async () => {
    await leaveTracking(true);

    expect(await AsyncStorage.getItem(DISCLOSURE_KEY)).toBeNull();
  });

  it('leaveTracking(false) (a forced sign-out) keeps the disclosure', async () => {
    await leaveTracking(false);

    expect(await AsyncStorage.getItem(DISCLOSURE_KEY)).toBe('yes');
  });
});
