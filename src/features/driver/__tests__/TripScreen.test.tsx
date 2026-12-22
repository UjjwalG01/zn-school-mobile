import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { type DriverMe, type DriverTrip, getDriverMe, getDriverTrips } from '../../../api/driver';
import { getSchoolToday, getTenantSettings } from '../../../api/settings';
import { resetSessionForTests, selectTenant } from '../../../auth/session';
import { formatTimestamp } from '../../../lib/date';
import { beginTrip, finishTrip } from '../actions';
import TripScreen from '../TripScreen';
import { resetTrackingForTests, setTracking, type TrackingRecord } from '../gps/record';

let mockTripId = 'T1';
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: mockTripId }),
  useRouter: () => ({ push: jest.fn() }),
  Redirect: () => null,
}));
jest.mock('../../../api/driver');
jest.mock('../../../api/settings');
jest.mock('../actions', () => ({
  beginTrip: jest.fn(async () => true),
  finishTrip: jest.fn(async () => true),
  continueHere: jest.fn(async () => true),
}));
jest.mock('../gps/controller', () => ({ followMe: jest.fn(async () => undefined) }));

const GPS: DriverMe['gps'] = { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 };
const ME: DriverMe = {
  driver: { id: 'd1', fullName: 'Ram Thapa', staffCode: 'DRV-01', ineligibleReason: null },
  today: '2026-11-25',
  modes: { trip: true, workingHours: false },
  gps: GPS,
  workingHoursMaxMinutes: 480,
  vehicles: [],
  openSession: null,
};

const TRIP: DriverTrip = {
  id: 'T1',
  serviceDate: '2026-11-25',
  status: 'scheduled',
  tripType: 'regular',
  departureTime: '07:00',
  endTime: '07:45',
  plannedStart: '2026-11-25T01:15:00.000Z',
  plannedEnd: '2026-11-25T02:00:00.000Z',
  startAllowedFrom: '2026-11-25T00:45:00.000Z',
  actualStart: null,
  actualEnd: null,
  cancelReason: null,
  notes: null,
  routeCode: 'R1',
  routeName: 'North Loop',
  direction: null,
  vehicleName: 'Bus 1',
  vehicleRegistrationNo: 'BA 1 KHA 1234',
  stops: [
    { stopId: 's1', sequence: 1, name: 'Gate', plannedOffsetMinutes: 0, arrivedAt: null },
    { stopId: 's2', sequence: 2, name: 'Bazaar', plannedOffsetMinutes: 15, arrivedAt: '2026-11-25T01:40:00.000Z' },
  ],
};

let client: QueryClient;
const renderTrip = () =>
  render(
    <QueryClientProvider client={client}>
      <TripScreen />
    </QueryClientProvider>,
  );

const RECORD: TrackingRecord = {
  tenantId: 't1',
  sessionId: 'S1',
  tripId: 'T1',
  mode: 'trip',
  expiresAt: '2026-11-25T22:00:00.000Z',
  gps: GPS,
  on: true,
};

beforeEach(() => {
  mockTripId = 'T1';
  resetSessionForTests();
  selectTenant('t1');
  resetTrackingForTests();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(getDriverMe).mockResolvedValue(ME);
  jest.mocked(getDriverTrips).mockResolvedValue([TRIP]);
  jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'gregorian' } as never);
  jest.mocked(getSchoolToday).mockResolvedValue('2031-05-17');
});

afterEach(() => {
  client.clear();
  jest.clearAllMocks();
});

describe('trip screen: which trip', () => {
  it('shows the gone text when the trip id is not in the trips list', async () => {
    mockTripId = 'T404';
    await renderTrip();

    expect(await screen.findByText('This trip is no longer in your list.')).toBeTruthy();
    expect(screen.queryByText('North Loop')).toBeNull();
  });

  it('shows the route, its vehicle and the status', async () => {
    await renderTrip();

    expect(await screen.findByText('North Loop')).toBeTruthy();
    expect(screen.getByText('Scheduled')).toBeTruthy();
  });

  it('shows the direction after the route name in the title', async () => {
    jest.mocked(getDriverTrips).mockResolvedValue([{ ...TRIP, direction: 'drop' }]);
    await renderTrip();

    expect(await screen.findByText('North Loop · Drop')).toBeTruthy();
    expect(screen.queryByText('North Loop', { exact: true })).toBeNull();
  });

  it('shows only the route name when the trip has no direction', async () => {
    await renderTrip();

    expect(await screen.findByText('North Loop', { exact: true })).toBeTruthy();
  });
});

describe('trip screen: actions by status', () => {
  it('a scheduled trip offers Start, which starts the trip', async () => {
    await renderTrip();

    const start = await screen.findByRole('button', { name: 'Start trip' });
    expect(start.props.accessibilityState).toMatchObject({ disabled: false });
    expect(screen.queryByRole('button', { name: 'Complete trip' })).toBeNull();

    fireEvent.press(start);

    await waitFor(() => expect(beginTrip).toHaveBeenCalledWith(client, 't1', TRIP, GPS));
  });

  it('disables Start while the driver is not eligible today', async () => {
    jest.mocked(getDriverMe).mockResolvedValue({
      ...ME,
      driver: { ...ME.driver, ineligibleReason: 'Licence expired on 2026-11-01' },
    });
    await renderTrip();

    const start = await screen.findByRole('button', { name: 'Start trip' });
    expect(start.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('You cannot drive today: Licence expired on 2026-11-01')).toBeTruthy();
  });

  it('shows "can be started from" only while that time is still ahead', async () => {
    const startAllowed = Date.parse(TRIP.startAllowedFrom);
    const now = jest.spyOn(Date, 'now').mockReturnValue(startAllowed - 60 * 60_000);
    await renderTrip();
    expect(await screen.findByText(`Can be started from ${formatTimestamp(startAllowed, 'gregorian')}`)).toBeTruthy();
    now.mockRestore();

    client.clear();
    const later = jest.spyOn(Date, 'now').mockReturnValue(startAllowed + 60 * 60_000);
    await renderTrip();
    await screen.findByText('North Loop');
    expect(screen.queryByText(/^Can be started from/)).toBeNull();
    later.mockRestore();
  });

  it('a running trip offers Complete and no Start', async () => {
    jest.mocked(getDriverTrips).mockResolvedValue([{ ...TRIP, status: 'in_progress' }]);
    await renderTrip();

    const complete = await screen.findByRole('button', { name: 'Complete trip' });
    expect(screen.queryByRole('button', { name: 'Start trip' })).toBeNull();

    fireEvent.press(complete);

    await waitFor(() => expect(finishTrip).toHaveBeenCalledWith(client, 't1', expect.objectContaining({ id: 'T1' }), GPS));
  });
});

describe('trip screen: the stats of this phone', () => {
  it('shows the stats card when this phone sends this trip', async () => {
    setTracking({ record: RECORD, problem: null, waiting: 3, lastFixAt: null, lastUploadAt: null });
    await renderTrip();

    expect(await screen.findByText('Waiting to be sent: 3')).toBeTruthy();
    expect(screen.getByText('Last position: not yet')).toBeTruthy();
    expect(screen.getByText('Last sent: not yet')).toBeTruthy();
  });

  it('hides the stats card when this phone sends another trip', async () => {
    setTracking({ record: { ...RECORD, tripId: 'T9' }, problem: null, waiting: 3 });
    await renderTrip();

    await screen.findByText('North Loop');
    expect(screen.queryByText('Waiting to be sent: 3')).toBeNull();
  });

  it('hides the stats card when tracking is off', async () => {
    setTracking({ record: { ...RECORD, on: false }, problem: null, waiting: 3 });
    await renderTrip();

    await screen.findByText('North Loop');
    expect(screen.queryByText('Waiting to be sent: 3')).toBeNull();
  });

  it('shows the lost count only when points were dropped', async () => {
    setTracking({ record: RECORD, problem: null, waiting: 0, dropped: 2 });
    await renderTrip();

    expect(await screen.findByText('Not sent (lost): 2')).toBeTruthy();
  });
});

describe('trip screen: stops', () => {
  it('shows the planned time of each stop, and the reached time once arrived', async () => {
    await renderTrip();

    const planned = (offset: number) => formatTimestamp(Date.parse(TRIP.plannedStart) + offset * 60_000, 'gregorian');
    expect(await screen.findByText(`1. Gate`)).toBeTruthy();
    expect(screen.getByText(`Planned ${planned(0)}`)).toBeTruthy();
    expect(screen.getByText(`2. Bazaar`)).toBeTruthy();
    expect(screen.getByText(`Planned ${planned(15)}`)).toBeTruthy();
    expect(screen.getByText(`Reached ${formatTimestamp(Date.parse('2026-11-25T01:40:00.000Z'), 'gregorian')}`)).toBeTruthy();
    expect(screen.getAllByText(/^Reached /)).toHaveLength(1);
  });

  it("shows the stop times in the school's zone, not the phone's", async () => {
    jest
      .mocked(getTenantSettings)
      .mockResolvedValue({ calendarPreference: 'gregorian', timezone: 'Pacific/Kiritimati' } as never);
    await renderTrip();

    expect(await screen.findByText('Planned 2026-11-25 15:15')).toBeTruthy();
    expect(screen.getByText('Planned 2026-11-25 15:30')).toBeTruthy();
    expect(screen.getByText('Reached 2026-11-25 15:40')).toBeTruthy();
  });
});
