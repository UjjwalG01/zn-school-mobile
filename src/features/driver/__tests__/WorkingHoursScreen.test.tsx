import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { type DriverMe, type DriverSession, getDriverMe } from '../../../api/driver';
import { getSchoolToday, getTenantSettings } from '../../../api/settings';
import { resetSessionForTests, selectTenant } from '../../../auth/session';
import { beginWorkingHours, finishWorkingHours } from '../actions';
import WorkingHoursScreen from '../WorkingHoursScreen';

jest.mock('expo-router', () => ({ Redirect: () => null, useRouter: () => ({ push: jest.fn() }) }));
jest.mock('../../../api/driver');
jest.mock('../../../api/settings');
// The picker is a core Modal list with its own tests; here a press picks the first vehicle.
jest.mock('../../../components/SelectField', () => {
  const { createElement } = jest.requireActual('react');
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    SelectField: ({ label, options, onChange }: { label: string; options: { value: string }[]; onChange: (v: string) => void }) =>
      createElement(
        Pressable,
        { accessibilityRole: 'button', accessibilityLabel: label, onPress: () => onChange(options[0]!.value) },
        createElement(Text, null, label),
      ),
  };
});
jest.mock('../actions', () => ({
  beginWorkingHours: jest.fn(async () => true),
  finishWorkingHours: jest.fn(async () => true),
  continueHere: jest.fn(async () => true),
}));
jest.mock('../gps/controller', () => ({ followMe: jest.fn(async () => undefined) }));

const GPS: DriverMe['gps'] = { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 };
const BUS = { id: 'v1', name: 'Bus 1', registrationNo: 'BA 1 KHA 1234' };
const ME: DriverMe = {
  driver: { id: 'd1', fullName: 'Ram Thapa', staffCode: 'DRV-01', ineligibleReason: null },
  today: '2026-11-25',
  modes: { trip: true, workingHours: true },
  gps: GPS,
  workingHoursMaxMinutes: 480,
  vehicles: [BUS],
  openSession: null,
} as DriverMe;

const SESSION: DriverSession = {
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
const renderScreen = () =>
  render(
    <QueryClientProvider client={client}>
      <WorkingHoursScreen />
    </QueryClientProvider>,
  );

beforeEach(() => {
  resetSessionForTests();
  selectTenant('t1');
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(getDriverMe).mockResolvedValue(ME);
  jest.mocked(getTenantSettings).mockResolvedValue({ calendarPreference: 'gregorian' } as never);
  jest.mocked(getSchoolToday).mockResolvedValue('2026-11-25'); // DateConfigGate also waits for the school's today
});

afterEach(() => {
  client.clear();
  jest.clearAllMocks();
});

describe('working hours: an open session', () => {
  it('End calls finishWorkingHours with the open session id', async () => {
    jest.mocked(getDriverMe).mockResolvedValue({ ...ME, openSession: SESSION });
    await renderScreen();

    fireEvent.press(await screen.findByRole('button', { name: 'End working hours' }));

    await waitFor(() => expect(finishWorkingHours).toHaveBeenCalledWith(client, 't1', 'S1'));
    expect(screen.queryByRole('button', { name: 'Start working hours' })).toBeNull();
  });

  it("shows the end time in the school's zone, not the phone's", async () => {
    jest.mocked(getDriverMe).mockResolvedValue({ ...ME, openSession: SESSION });
    jest
      .mocked(getTenantSettings)
      .mockResolvedValue({ calendarPreference: 'gregorian', timezone: 'Pacific/Kiritimati' } as never);
    await renderScreen();

    expect(await screen.findByText('Open until 2026-11-26 08:00')).toBeTruthy();
  });

  it('shows the ineligible reason as a warning', async () => {
    jest.mocked(getDriverMe).mockResolvedValue({
      ...ME,
      openSession: SESSION,
      driver: { ...ME.driver, ineligibleReason: 'Licence expired on 2026-11-01' },
    });
    await renderScreen();

    expect(await screen.findByText('You cannot drive today: Licence expired on 2026-11-01')).toBeTruthy();
  });
});

describe('working hours: starting', () => {
  it('says so when no vehicle can be used today', async () => {
    jest.mocked(getDriverMe).mockResolvedValue({ ...ME, vehicles: [] });
    await renderScreen();

    expect(await screen.findByText('No vehicle can be used for working hours today. Ask your school office.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start working hours' })).toBeNull();
  });

  it('Start stays disabled until a vehicle is chosen, then starts on that vehicle', async () => {
    await renderScreen();

    const start = await screen.findByRole('button', { name: 'Start working hours' });
    expect(start.props.accessibilityState).toMatchObject({ disabled: true });

    fireEvent.press(screen.getByRole('button', { name: 'Vehicle' }));

    const enabled = await waitFor(() => {
      const button = screen.getByRole('button', { name: 'Start working hours' });
      expect(button.props.accessibilityState).toMatchObject({ disabled: false });
      return button;
    });
    // Awaited inside act: the job's `finally` (setBusy false) must land before the test ends, or it leaks into the next test.
    await act(async () => {
      fireEvent.press(enabled);
    });

    expect(beginWorkingHours).toHaveBeenCalledWith(client, 't1', 'v1', GPS);
  });

  it('Start stays disabled after a vehicle is chosen while a trip is open, and pressing it starts nothing', async () => {
    jest.mocked(getDriverMe).mockResolvedValue({ ...ME, openSession: { ...SESSION, mode: 'trip', tripId: 'T1' } });
    await renderScreen();

    fireEvent.press(await screen.findByRole('button', { name: 'Vehicle' }));
    // Let the choice render: without it the button is still disabled only because no vehicle is chosen yet.
    await act(async () => {});
    expect(screen.getByText('Vehicle')).toBeTruthy();

    const start = screen.getByRole('button', { name: 'Start working hours' });
    expect(start.props.accessibilityState).toMatchObject({ disabled: true });

    fireEvent.press(start);

    expect(beginWorkingHours).not.toHaveBeenCalled();
  });
});
