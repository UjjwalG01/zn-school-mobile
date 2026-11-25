import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ApiError, NETWORK_ERROR_CODE } from '../../../api/errors';
import { type DriverMe, getDriverMe } from '../../../api/driver';
import { resetSessionForTests, selectTenant } from '../../../auth/session';
import DriverHomeScreen from '../DriverHomeScreen';
import { driverMeKey } from '../queries';

jest.mock('../../../api/driver');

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

  it('says "not set up as a driver" on 403 TRANSPORT_NOT_A_DRIVER', async () => {
    jest.mocked(getDriverMe).mockRejectedValue(new ApiError(403, 'No driver', 'TRANSPORT_NOT_A_DRIVER'));
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(screen.getByText('Not set up as a driver')).toBeTruthy());
    expect(screen.queryByText('Ram Thapa')).toBeNull();
  });

  it('still says "not set up as a driver", not the cached profile, when a refresh gets that answer', async () => {
    client.setQueryData(driverMeKey('t1'), ME, { updatedAt: Date.now() - 2 * 24 * 60 * 60 * 1000 });
    jest.mocked(getDriverMe).mockRejectedValue(new ApiError(403, 'No driver', 'TRANSPORT_NOT_A_DRIVER'));
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(getDriverMe).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('Not set up as a driver')).toBeTruthy());
    expect(screen.queryByText('Ram Thapa')).toBeNull();
  });

  it('offers a retry when the network is down', async () => {
    jest.mocked(getDriverMe).mockRejectedValue(new ApiError(0, 'offline', NETWORK_ERROR_CODE));
    await render(<DriverHomeScreen />, { wrapper });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy());
    await userEvent.setup().press(screen.getByRole('button', { name: 'Try again' }));
    expect(getDriverMe).toHaveBeenCalledTimes(2);
  });
});
