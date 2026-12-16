import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { DriverMe, DriverSession } from '../src/api/driver';
import { driverMeKey } from '../src/auth/queries';
import { resetSessionForTests, selectTenant, setShells, startSession } from '../src/auth/session';
import DriverLayout from '../app/driver/_layout';
import DriverTabsLayout from '../app/driver/(tabs)/_layout';

// The follow hook needs a QueryClientProvider and the native location modules; its own test covers it.
jest.mock('../src/features/driver/gps/useFollowTracking', () => ({ useFollowTracking: jest.fn() }));

type MockScreen = { name: string; href: unknown };
const mockScreens: MockScreen[] = [];
const mockRedirect = jest.fn();
jest.mock('expo-router', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Tabs = ({ children }: { children: ReactNode }) => createElement(View, null, children);
  Tabs.Screen = function MockTabsScreen({ name, options }: { name: string; options?: { href?: unknown } }) {
    mockScreens.push({ name, href: options?.href });
    return null;
  };
  const Stack = ({ children }: { children: ReactNode }) => createElement(View, null, children);
  Stack.Screen = function MockStackScreen() {
    return null;
  };
  return {
    Tabs,
    Stack,
    Redirect: ({ href }: { href: string }) => {
      mockRedirect(href);
      return null;
    },
  };
});

const ME: DriverMe = {
  driver: { id: 'd1', fullName: 'Ram Thapa', staffCode: 'DRV-01', ineligibleReason: null },
  today: '2026-11-25',
  modes: { trip: true, workingHours: false },
  gps: { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 },
  workingHoursMaxMinutes: 480,
  vehicles: [],
  openSession: null,
};

const OPEN_HOURS: DriverSession = {
  id: 'S1',
  mode: 'working_hours',
  vehicleId: 'v1',
  tripId: null,
  deviceLabel: null,
  startedAt: '2026-11-25T10:00:00.000Z',
  expiresAt: '2026-11-25T18:00:00.000Z',
  endedAt: null,
  endReason: null,
  lastCapturedAt: null,
  lastReceivedAt: null,
};

let client: QueryClient;
const renderLayout = (Layout: () => ReactNode = DriverTabsLayout) =>
  render(
    <QueryClientProvider client={client}>
      <Layout />
    </QueryClientProvider>,
  );
/** The tabs the layout declared, with their `href` option (`null` = hidden). */
const tabs = () => Object.fromEntries(mockScreens.map((screen) => [screen.name, screen.href]));

beforeEach(() => {
  resetSessionForTests();
  mockScreens.length = 0;
  startSession();
  selectTenant('t1');
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  client.clear();
  jest.clearAllMocks();
});

describe('driver tab layout', () => {
  it('redirects to /resolve when the active shell is not the driver shell', async () => {
    setShells(['teacher', 'driver'], 'teacher');
    await renderLayout(DriverLayout);

    expect(mockRedirect).toHaveBeenCalledWith('/resolve');
    expect(mockScreens).toEqual([]);
  });

  it('shows the Trips and Profile tabs on the driver shell', async () => {
    setShells(['teacher', 'driver'], 'driver');
    client.setQueryData(driverMeKey('t1'), ME);
    await renderLayout();

    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockScreens.map((screen) => screen.name)).toEqual(['index', 'working-hours', 'profile']);
    expect(tabs()).toMatchObject({ index: undefined, profile: undefined });
  });

  it('hides the Working hours tab when the school does not allow that mode and no session is open', async () => {
    setShells(['teacher', 'driver'], 'driver');
    client.setQueryData(driverMeKey('t1'), { ...ME, modes: { trip: true, workingHours: false } });
    await renderLayout();

    expect(tabs()['working-hours']).toBeNull();
  });

  it('shows the Working hours tab when the school allows that mode', async () => {
    setShells(['teacher', 'driver'], 'driver');
    client.setQueryData(driverMeKey('t1'), { ...ME, modes: { trip: true, workingHours: true } });
    await renderLayout();

    expect(tabs()['working-hours']).toBeUndefined();
  });

  it('keeps the Working hours tab while a working_hours session is open, even if the school no longer allows it', async () => {
    setShells(['teacher', 'driver'], 'driver');
    client.setQueryData(driverMeKey('t1'), { ...ME, modes: { trip: true, workingHours: false }, openSession: OPEN_HOURS });
    await renderLayout();

    expect(tabs()['working-hours']).toBeUndefined();
  });

  it('hides the Working hours tab when the open session is a trip session and the mode is not allowed', async () => {
    setShells(['teacher', 'driver'], 'driver');
    client.setQueryData(driverMeKey('t1'), {
      ...ME,
      modes: { trip: true, workingHours: false },
      openSession: { ...OPEN_HOURS, mode: 'trip', tripId: 'T1' },
    });
    await renderLayout();

    expect(tabs()['working-hours']).toBeNull();
  });
});
