import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { type DriverMe, type DriverSession, type DriverTrip, getDriverMe, getDriverTrips } from '../../../api/driver';
import { getSchoolToday, getTenantSettings } from '../../../api/settings';
import { type BusLive, type BusTrip, type ChildBus, getChildBus, getChildBusLive } from '../../../api/transport';
import { resetSessionForTests, selectTenant } from '../../../auth/session';
import { DateConfigGate } from '../../../components/DateConfigGate';
import { formatTimestamp } from '../../../lib/date';
import TripScreen from '../../driver/TripScreen';
import WorkingHoursScreen from '../../driver/WorkingHoursScreen';
import { resetTrackingForTests } from '../../driver/gps/record';
import { BusCard } from '../../guardian/bus/BusCard';
import BusScreen from '../../guardian/bus/BusScreen';
import type { VisibilityContext } from '../../types';
import { useVisibilityContext } from '../../useVisibleFeatures';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'T1', studentId: 's1' }),
  useRouter: () => ({ push: jest.fn() }),
  useIsFocused: () => true,
  Redirect: () => null,
}));
jest.mock('react-native-webview', () => {
  const { createElement, forwardRef } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { WebView: forwardRef(() => createElement(View)) };
});
jest.mock('../../../lib/env', () => ({ env: { appEnv: 'development', apiUrl: 'https://api.test' } }));
jest.mock('../../../api/driver');
jest.mock('../../../api/settings');
jest.mock('../../../api/transport');
jest.mock('../../useVisibleFeatures', () => ({ useVisibilityContext: jest.fn() }));
jest.mock('../../driver/actions', () => ({
  beginTrip: jest.fn(async () => true),
  finishTrip: jest.fn(async () => true),
  beginWorkingHours: jest.fn(async () => true),
  finishWorkingHours: jest.fn(async () => true),
  continueHere: jest.fn(async () => true),
}));
jest.mock('../../driver/gps/controller', () => ({ followMe: jest.fn(async () => undefined) }));

const KIRITIMATI = 'Pacific/Kiritimati';
const PAGO_PAGO = 'Pacific/Pago_Pago';
const NOW = '2026-11-25T03:00:00.000Z';

const freeze = (iso: string) =>
  jest.useFakeTimers({
    now: Date.parse(iso),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });

const at = (iso: string) => Date.parse(iso);

afterEach(() => {
  jest.useRealTimers();
});

describe('formatTimestamp in the school zone', () => {
  beforeEach(() => freeze(NOW));

  it('shows only HH:mm for an instant that is today in the school zone', () => {
    expect(formatTimestamp(at('2026-11-25T01:15:00Z'), 'gregorian', KIRITIMATI)).toBe('15:15');
    expect(formatTimestamp(at('2026-11-25T01:15:00Z'), 'gregorian', PAGO_PAGO)).toBe('14:15');
  });

  it('shows the school-zone date and time for another day', () => {
    expect(formatTimestamp(at('2026-11-20T01:15:00Z'), 'gregorian', KIRITIMATI)).toBe('2026-11-20 15:15');
    expect(formatTimestamp(at('2026-11-20T01:15:00Z'), 'gregorian', PAGO_PAGO)).toBe('2026-11-19 14:15');
  });

  it('judges today by the school zone, not the phone zone', () => {
    freeze('2026-11-25T09:00:00Z');
    expect(formatTimestamp(at('2026-11-25T11:00:00Z'), 'gregorian', KIRITIMATI)).toBe('2026-11-26 01:00');
    expect(formatTimestamp(at('2026-11-25T12:00:00Z'), 'gregorian', PAGO_PAGO)).toBe('2026-11-25 01:00');
    expect(formatTimestamp(at('2026-11-25T11:00:00Z'), 'gregorian')).toMatch(/^\d{2}:\d{2}$/);

    freeze('2026-11-25T11:00:00Z');
    expect(formatTimestamp(at('2026-11-25T09:30:00Z'), 'gregorian', KIRITIMATI)).toBe('2026-11-25 23:30');
    expect(formatTimestamp(at('2026-11-25T09:30:00Z'), 'gregorian')).toMatch(/^\d{2}:\d{2}$/);
  });

  it('shows the Nepali date of the school-zone day on the Nepali calendar', () => {
    // AD 2026-11-20 is BS 2083-08-04; AD 2026-11-19 is BS 2083-08-03.
    expect(formatTimestamp(at('2026-11-20T01:15:00Z'), 'nepali', KIRITIMATI)).toBe('2083-08-04 15:15');
    expect(formatTimestamp(at('2026-11-20T01:15:00Z'), 'nepali', PAGO_PAGO)).toBe('2083-08-03 14:15');
  });

  it('shows midnight as 00:mm, never 24:mm', () => {
    expect(formatTimestamp(at('2026-11-24T10:05:00Z'), 'gregorian', KIRITIMATI)).toBe('00:05');
    expect(formatTimestamp(at('2026-11-25T11:05:00Z'), 'gregorian', PAGO_PAGO)).toBe('2026-11-25 00:05');
  });

  it('falls back to the phone zone for an invalid or missing zone', () => {
    for (const iso of ['2026-11-25T01:15:00Z', '2026-11-20T01:15:00Z']) {
      for (const calendar of ['gregorian', 'nepali'] as const) {
        const phone = formatTimestamp(at(iso), calendar);
        expect(formatTimestamp(at(iso), calendar, 'Mars/Olympus_Mons')).toBe(phone);
        expect(formatTimestamp(at(iso), calendar, undefined)).toBe(phone);
        expect(formatTimestamp(at(iso), calendar, null)).toBe(phone);
        expect(formatTimestamp(at(iso), calendar, '')).toBe(phone);
      }
    }
  });
});

let client: QueryClient;
const withClient = (node: ReactNode) => render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
const settings = (timezone?: string) =>
  jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'gregorian', timezone } as never);

beforeEach(() => {
  resetSessionForTests();
  selectTenant('t1');
  resetTrackingForTests();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(getSchoolToday).mockResolvedValue('2026-11-25');
});

afterEach(() => {
  client.clear();
  jest.clearAllMocks();
});

describe('guardian bus screens in the school zone', () => {
  const STOPS = [
    { stopId: 'p1', sequence: 1, name: 'Gate', latitude: 27.7, longitude: 85.3, plannedOffsetMinutes: 0, arrivedAt: '2026-11-25T01:20:00.000Z' },
    { stopId: 'p2', sequence: 2, name: 'Bazaar', latitude: 27.71, longitude: 85.31, plannedOffsetMinutes: 15, arrivedAt: '2026-11-25T01:40:00.000Z' },
    { stopId: 'p3', sequence: 3, name: 'Temple', latitude: 27.72, longitude: 85.32, plannedOffsetMinutes: 30, arrivedAt: null },
  ];
  const TRIP = {
    id: 'trip-1',
    serviceDate: '2026-11-25',
    status: 'in_progress',
    tripType: 'regular',
    direction: null,
    plannedStart: '2026-11-25T01:15:00.000Z',
    plannedEnd: '2026-11-25T02:00:00.000Z',
    actualStart: null,
    actualEnd: null,
    cancelReason: null,
    routeName: 'Route A',
    vehicleName: 'Bus 1',
    vehicleRegistrationNo: 'BA 1 KHA 1234',
    stops: STOPS,
  } as BusTrip;
  const BUS: ChildBus = { today: '2026-11-25', assignment: null, trips: [TRIP] };
  const LIVE: BusLive = {
    asOf: '2026-11-25T01:45:00.000Z',
    trip: TRIP,
    tracking: 'online',
    position: { latitude: 27.71, longitude: 85.31, headingDeg: null, capturedAt: '2026-11-25T01:44:00.000Z' },
  };

  beforeEach(() => {
    freeze(NOW);
    jest.mocked(useVisibilityContext).mockReturnValue({
      audience: 'guardian',
      tenantId: 't1',
      permissions: { all: false, keys: ['portal.transport.read'] },
      licenseModules: ['transport'],
      mobileModules: {},
    } as unknown as VisibilityContext);
    jest.mocked(getChildBus).mockResolvedValue(BUS);
    jest.mocked(getChildBusLive).mockResolvedValue(LIVE);
  });

  const guardian = (node: ReactNode) => withClient(<DateConfigGate needsToday={false}>{node}</DateConfigGate>);

  it('BusCard shows the trip time in the school zone', async () => {
    settings(KIRITIMATI);
    await guardian(<BusCard studentId="s1" />);
    expect(await screen.findByText('Route A · 15:15')).toBeTruthy();
  });

  it('BusCard shows the trip time in a school zone behind UTC', async () => {
    settings(PAGO_PAGO);
    await guardian(<BusCard studentId="s1" />);
    expect(await screen.findByText('Route A · 14:15')).toBeTruthy();
  });

  it('BusScreen shows the banner time and each reached stop in the school zone', async () => {
    settings(KIRITIMATI);
    await guardian(<BusScreen />);
    expect(await screen.findByText('Live. Last location at 15:44.')).toBeTruthy();
    expect(screen.getByText('Reached at 15:20')).toBeTruthy();
    expect(screen.getByText('Reached at 15:40')).toBeTruthy();
    expect(screen.getAllByText(/^Reached at /)).toHaveLength(2);
  });
});

describe('driver screens in the school zone', () => {
  const GPS: DriverMe['gps'] = { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 };
  const SESSION: DriverSession = {
    id: 'S1',
    mode: 'working_hours',
    vehicleId: 'v1',
    tripId: null,
    deviceLabel: null,
    startedAt: '2026-11-25T02:00:00.000Z',
    expiresAt: '2026-11-25T18:00:00.000Z',
    endedAt: null,
    endReason: null,
    lastCapturedAt: null,
    lastReceivedAt: null,
  };
  const ME: DriverMe = {
    driver: { id: 'd1', fullName: 'Ram Thapa', staffCode: 'DRV-01', ineligibleReason: null },
    today: '2026-11-25',
    modes: { trip: true, workingHours: true },
    gps: GPS,
    workingHoursMaxMinutes: 480,
    vehicles: [{ id: 'v1', name: 'Bus 1', registrationNo: 'BA 1 KHA 1234' }],
    openSession: null,
  } as DriverMe;
  const TRIP: DriverTrip = {
    id: 'T1',
    serviceDate: '2026-11-25',
    status: 'in_progress',
    tripType: 'regular',
    departureTime: '07:00',
    endTime: '07:45',
    plannedStart: '2026-11-25T01:15:00.000Z',
    plannedEnd: '2026-11-25T02:00:00.000Z',
    startAllowedFrom: '2026-11-25T00:45:00.000Z',
    actualStart: '2026-11-25T01:16:00.000Z',
    actualEnd: null,
    cancelReason: null,
    notes: null,
    routeCode: 'R1',
    routeName: 'North Loop',
    direction: null,
    vehicleName: 'Bus 1',
    vehicleRegistrationNo: 'BA 1 KHA 1234',
    stops: [
      { stopId: 's1', sequence: 1, name: 'Gate', plannedOffsetMinutes: 0, arrivedAt: '2026-11-25T01:20:00.000Z' },
      { stopId: 's2', sequence: 2, name: 'Bazaar', plannedOffsetMinutes: 15, arrivedAt: '2026-11-25T01:40:00.000Z' },
      { stopId: 's3', sequence: 3, name: 'Temple', plannedOffsetMinutes: 30, arrivedAt: null },
    ],
  };

  beforeEach(() => {
    freeze(NOW);
    jest.mocked(getDriverMe).mockResolvedValue(ME);
    jest.mocked(getDriverTrips).mockResolvedValue([TRIP]);
  });

  it('TripScreen shows planned and reached stop times in the school zone', async () => {
    settings(KIRITIMATI);
    await withClient(<TripScreen />);
    expect(await screen.findByText('Planned 15:15')).toBeTruthy();
    expect(screen.getByText('Planned 15:30')).toBeTruthy();
    expect(screen.getByText('Planned 15:45')).toBeTruthy();
    expect(screen.getByText('Reached 15:20')).toBeTruthy();
    expect(screen.getByText('Reached 15:40')).toBeTruthy();
  });

  it('WorkingHoursScreen shows the open-until time in the school zone', async () => {
    settings(PAGO_PAGO);
    jest.mocked(getDriverMe).mockResolvedValue({ ...ME, openSession: SESSION });
    await withClient(<WorkingHoursScreen />);
    expect(await screen.findByText('Open until 2026-11-25 07:00')).toBeTruthy();
  });

  it('WorkingHoursScreen shows the phone-zone time while the settings have no time zone', async () => {
    settings(undefined);
    jest.mocked(getDriverMe).mockResolvedValue({ ...ME, openSession: SESSION });
    await withClient(<WorkingHoursScreen />);
    expect(await screen.findByText(`Open until ${formatTimestamp(at(SESSION.expiresAt), 'gregorian')}`)).toBeTruthy();
  });
});
