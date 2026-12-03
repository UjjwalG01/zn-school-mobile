import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ApiError, NETWORK_ERROR_CODE } from '../../../api/errors';
import { type DriverMe, type DriverTrip, getDriverMe, getDriverTrips } from '../../../api/driver';
import { getSchoolToday, getTenantSettings } from '../../../api/settings';
import { driverMeKey } from '../../../auth/queries';
import { resetSessionForTests, selectTenant } from '../../../auth/session';
import { finishTrip } from '../actions';
import DriverHomeScreen, { routeTitle } from '../DriverHomeScreen';

const mockRedirect = jest.fn();
jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('../../../api/driver');
jest.mock('../../../api/settings');
// The follow hook of the profile query starts and stops the phone's position: its own tests cover that.
jest.mock('../gps/controller', () => ({ followMe: jest.fn(async () => undefined) }));
jest.mock('../actions', () => ({ finishTrip: jest.fn(async () => true) }));

const ME: DriverMe = {
  driver: { id: 'd1', fullName: 'Ram Thapa', staffCode: 'DRV-01', ineligibleReason: null },
  today: '2026-11-25',
  modes: { trip: true, workingHours: false },
  gps: { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 },
  workingHoursMaxMinutes: 480,
  vehicles: [],
  openSession: null,
};

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  resetSessionForTests();
  selectTenant('t1');
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(getDriverMe).mockResolvedValue(ME);
  jest.mocked(getDriverTrips).mockResolvedValue([]);
  jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'gregorian' } as never);
  jest.mocked(getSchoolToday).mockResolvedValue('2031-05-17');
});

afterEach(() => {
  client.clear(); // release gc timers so Jest can exit
  jest.clearAllMocks();
});

describe('driver home', () => {
  it('shows the driver profile', async () => {
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(screen.getByText('Ram Thapa')).toBeTruthy());
    expect(screen.getByText('DRV-01')).toBeTruthy();
  });

  it('shows the ineligible reason as a warning, above the profile', async () => {
    jest.mocked(getDriverMe).mockResolvedValue({
      ...ME,
      driver: { ...ME.driver, ineligibleReason: 'Licence expired on 2026-11-01' },
    });
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() =>
      expect(screen.getByText('You cannot drive today: Licence expired on 2026-11-01')).toBeTruthy(),
    );
    expect(screen.getByText('Ram Thapa')).toBeTruthy();
  });

  it('redirects to the resolve gate when there is no driver profile (null)', async () => {
    jest.mocked(getDriverMe).mockResolvedValue(null);
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/resolve'));
  });

  it('redirects, not the cached profile, when a refresh finds no profile', async () => {
    client.setQueryData(driverMeKey('t1'), ME, { updatedAt: Date.now() - 2 * 24 * 60 * 60 * 1000 });
    jest.mocked(getDriverMe).mockResolvedValue(null);
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/resolve'));
    expect(screen.queryByText('Ram Thapa')).toBeNull();
  });

  it('lists a running trip before the scheduled ones', async () => {
    const trip = (id: string, routeName: string, status: DriverTrip['status']) =>
      ({ id, routeName, status, serviceDate: '2026-11-25', departureTime: '07:00', endTime: '07:45', vehicleName: 'Bus' }) as DriverTrip;
    jest.mocked(getDriverTrips).mockResolvedValue([trip('a', 'Morning Loop', 'scheduled'), trip('b', 'Ring Road', 'in_progress')]);
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(screen.getByLabelText(/^Ring Road,/)).toBeTruthy());
    const labels = screen.getAllByLabelText(/^(Morning Loop|Ring Road),/).map((element) => element.props.accessibilityLabel);
    expect(labels[0]).toMatch(/^Ring Road,/);
    expect(labels[1]).toMatch(/^Morning Loop,/);
  });

  it('shows the route with its direction on the trip card and in its label', async () => {
    const drop = {
      id: 'D1',
      routeName: 'Ring Road',
      direction: 'drop',
      status: 'scheduled',
      serviceDate: '2026-11-25',
      departureTime: '07:00',
      endTime: '07:45',
      vehicleName: 'Bus',
    } as DriverTrip;
    jest.mocked(getDriverTrips).mockResolvedValue([drop]);
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(screen.getByText('Ring Road · Drop')).toBeTruthy());
    expect(screen.getByLabelText(/^Ring Road · Drop, 07:00,/)).toBeTruthy();
  });

  it('offers a retry when the network is down', async () => {
    jest.mocked(getDriverMe).mockRejectedValue(new ApiError(0, 'offline', NETWORK_ERROR_CODE));
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy());
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(getDriverMe).toHaveBeenCalledTimes(2);
  });

  describe('running trip', () => {
    const trip = (status: DriverTrip['status']) =>
      ({
        id: 'T1',
        routeName: 'Ring Road',
        status,
        serviceDate: '2026-11-25',
        departureTime: '07:00',
        endTime: '07:45',
        vehicleName: 'Bus',
      }) as DriverTrip;

    it('shows the running title, no status badge, and the Complete trip button', async () => {
      jest.mocked(getDriverTrips).mockResolvedValue([trip('in_progress')]);
      await render(<DriverHomeScreen />, { wrapper });

      await waitFor(() => expect(screen.getByText('Running now')).toBeTruthy());
      expect(screen.queryByText('Running')).toBeNull();
      expect(screen.getByRole('button', { name: 'Complete trip' })).toBeTruthy();
    });

    it('a scheduled trip shows neither the running title nor the Complete button', async () => {
      jest.mocked(getDriverTrips).mockResolvedValue([trip('scheduled')]);
      await render(<DriverHomeScreen />, { wrapper });

      await waitFor(() => expect(screen.getByText('Ring Road')).toBeTruthy());
      expect(screen.queryByText('Running now')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Complete trip' })).toBeNull();
    });

    it('pressing Complete trip finishes the running trip with the driver gps settings', async () => {
      const running = trip('in_progress');
      jest.mocked(getDriverTrips).mockResolvedValue([running]);
      await render(<DriverHomeScreen />, { wrapper });

      await waitFor(() => expect(screen.getByRole('button', { name: 'Complete trip' })).toBeTruthy());
      await userEvent.setup().press(screen.getByRole('button', { name: 'Complete trip' }));

      expect(finishTrip).toHaveBeenCalledWith(client, 't1', running, ME.gps);
    });
  });
});

describe('routeTitle', () => {
  it('appends Pickup for a pickup run', () => {
    expect(routeTitle({ routeName: 'Ring Road', direction: 'pickup' })).toBe('Ring Road · Pickup');
  });

  it('appends Drop for a drop run', () => {
    expect(routeTitle({ routeName: 'Ring Road', direction: 'drop' })).toBe('Ring Road · Drop');
  });

  it('is only the route name when the direction is null', () => {
    expect(routeTitle({ routeName: 'Ring Road', direction: null })).toBe('Ring Road');
  });
});
