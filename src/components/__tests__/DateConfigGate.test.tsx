import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Text } from 'react-native';

import { ApiError, NETWORK_ERROR_CODE } from '../../api/errors';
import { getSchoolToday, getTenantSettings } from '../../api/settings';
import { resetSessionForTests, selectTenant } from '../../auth/session';
import { useCalendar, useSchoolToday } from '../../features/queries';
import { DateConfigGate } from '../DateConfigGate';

jest.mock('../../api/settings');

// A date that is not the machine's: a phone-date leak would not match it.
const SERVER_TODAY = '2031-05-17';

let client: QueryClient;
const renderGate = (children: ReactElement = <Text>content</Text>, needsToday?: boolean) =>
  render(
    <QueryClientProvider client={client}>
      <DateConfigGate needsToday={needsToday}>{children}</DateConfigGate>
    </QueryClientProvider>,
  );

function Calendar() {
  return <Text>{useCalendar()}</Text>;
}

function Today() {
  return <Text>{useSchoolToday()}</Text>;
}

beforeEach(() => {
  resetSessionForTests();
  selectTenant('t1');
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(getSchoolToday).mockResolvedValue(SERVER_TODAY);
});

afterEach(() => {
  client.clear();
  jest.clearAllMocks();
});

describe('DateConfigGate', () => {
  it('renders children with the tenant calendar once settings are loaded', async () => {
    jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'nepali' });
    await renderGate(<Calendar />);
    expect(await screen.findByText('nepali')).toBeTruthy();
  });

  it('renders children only when both settings and the school today are loaded', async () => {
    jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'nepali' });
    await renderGate(
      <>
        <Calendar />
        <Today />
      </>,
    );
    expect(await screen.findByText(SERVER_TODAY)).toBeTruthy();
    expect(screen.getByText('nepali')).toBeTruthy();
    expect(getSchoolToday).toHaveBeenCalledTimes(1);
  });

  it('renders children with cached settings while the school today is still pending, when needsToday is false', async () => {
    jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'nepali' });
    jest.mocked(getSchoolToday).mockReturnValue(new Promise(() => undefined));
    await renderGate(<Calendar />, false);
    expect(await screen.findByText('nepali')).toBeTruthy();
  });

  it('blocks the screen while loading', async () => {
    jest.mocked(getTenantSettings).mockReturnValue(new Promise(() => undefined));
    await renderGate();
    expect(screen.queryByText('content')).toBeNull();
    expect(screen.getAllByText('Loading…').length).toBeGreaterThan(0);
  });

  it('keeps loading while the school today is pending, even with settings loaded', async () => {
    jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'gregorian' });
    jest.mocked(getSchoolToday).mockReturnValue(new Promise(() => undefined));
    await renderGate();
    await waitFor(() => expect(getSchoolToday).toHaveBeenCalled());
    expect(screen.queryByText('content')).toBeNull();
    expect(screen.getAllByText('Loading…').length).toBeGreaterThan(0);
  });

  it('blocks the screen on a failed load, then recovers on retry', async () => {
    jest.mocked(getTenantSettings).mockRejectedValueOnce(new ApiError(500, 'x'));
    await renderGate();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText('content')).toBeNull();

    jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'gregorian' });
    await fireEvent.press(retry);
    expect(await screen.findByText('content')).toBeTruthy();
    expect(getTenantSettings).toHaveBeenCalledTimes(2);
  });

  it('shows the failed screen when the school today fails, and Retry asks the server again', async () => {
    jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'gregorian' });
    jest.mocked(getSchoolToday).mockRejectedValueOnce(new ApiError(500, 'x'));
    await renderGate();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText('content')).toBeNull();

    await fireEvent.press(retry);
    expect(await screen.findByText('content')).toBeTruthy();
    expect(getSchoolToday).toHaveBeenCalledTimes(2);
    expect(getTenantSettings).toHaveBeenCalledTimes(1);
  });

  it('says the server is unreachable when offline with nothing cached', async () => {
    jest.mocked(getTenantSettings).mockRejectedValue(new ApiError(0, 'x', NETWORK_ERROR_CODE));
    await renderGate();
    expect(await screen.findByText(/Could not reach the server/)).toBeTruthy();
    expect(screen.queryByText('content')).toBeNull();
  });

  it('renders nothing when the session layer handles the error', async () => {
    jest.mocked(getTenantSettings).mockRejectedValue(new ApiError(401, 'x'));
    await renderGate();
    await waitFor(() => expect(screen.toJSON()).toBeNull());
  });
});

describe('useCalendar', () => {
  it('throws outside the gate instead of assuming a calendar', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(
      render(
        <QueryClientProvider client={client}>
          <Calendar />
        </QueryClientProvider>,
      ),
    ).rejects.toThrow('DateConfigGate');
    log.mockRestore();
  });
});
