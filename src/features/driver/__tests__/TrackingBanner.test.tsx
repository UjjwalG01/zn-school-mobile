import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import type { DriverMe, DriverSession, DriverTrip } from '../../../api/driver';
import { resetSessionForTests, selectTenant } from '../../../auth/session';
import { resetTrackingForTests, type TrackingRecord, type TrackingProblem, setTracking } from '../gps/record';
import { continueHere } from '../actions';
import { TrackingBanner } from '../TrackingBanner';

jest.mock('../actions', () => ({ continueHere: jest.fn(async () => true) }));

const GPS: DriverMe['gps'] = { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 };
const ME = { gps: GPS } as DriverMe;
const RUNNING = [{ id: 'T1', status: 'in_progress' }] as DriverTrip[];
const ELSEWHERE = { id: 'S9', mode: 'trip', tripId: 'T9', endedAt: null } as unknown as DriverSession;

const RECORD: TrackingRecord = {
  tenantId: 't1',
  sessionId: 'S1',
  tripId: 'T1',
  mode: 'trip',
  expiresAt: '2026-11-25T22:00:00.000Z',
  gps: GPS,
  on: true,
};

let client: QueryClient;
const renderBanner = async (props: Partial<{ me: DriverMe | null; trips: DriverTrip[] | undefined }> = {}) =>
  render(
    <QueryClientProvider client={client}>
      <TrackingBanner me={props.me === undefined ? ME : props.me} trips={props.trips} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  resetSessionForTests();
  selectTenant('t1');
  resetTrackingForTests();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  client.clear();
  jest.clearAllMocks();
});

describe('tracking banner: this phone sends the position', () => {
  it('shows the info text when tracking is on without a problem', async () => {
    setTracking({ record: RECORD, problem: null });
    await renderBanner();

    expect(screen.getByText('The position of the bus is being sent.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open settings' })).toBeNull();
  });

  it.each<[TrackingProblem, string, boolean]>([
    ['permission', 'The app may not use the location. Allow it in the settings, or the position of the bus is not sent.', true],
    ['precise-off', 'Precise location is off. Switch it on in the settings for this app.', true],
    ['services-off', 'Location is switched off on this phone. Switch it on.', false],
    ['failed', 'The position could not be read. Pull down to try again; if this stays, close the app and open it again.', false],
    ['clock', "This phone's time is wrong, so its positions are refused. Set the time automatically in the settings.", true],
  ])('shows the %s problem and offers the settings only where the driver fixes it there', async (problem, text, settings) => {
    setTracking({ record: RECORD, problem });
    await renderBanner();

    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open settings' }) !== null).toBe(settings);
  });

  it('opens the system settings from the settings button', async () => {
    const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    setTracking({ record: RECORD, problem: 'clock' });
    await renderBanner();

    fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));

    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });

  it('does not treat a record of another school as on', async () => {
    setTracking({ record: { ...RECORD, tenantId: 't2' }, problem: null });
    await renderBanner({ trips: [] });

    expect(screen.queryByText('The position of the bus is being sent.')).toBeNull();
  });
});

describe('tracking banner: another phone or no phone', () => {
  it('offers to continue on this phone when the open session is elsewhere', async () => {
    setTracking({ record: null, elsewhere: ELSEWHERE });
    await renderBanner();

    expect(screen.getByText('Tracking for you is open on another phone.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Continue on this phone' }));

    expect(continueHere).toHaveBeenCalledWith(client, 't1', ELSEWHERE, GPS);
  });

  it('warns when a trip runs but its position is not sent from any phone', async () => {
    setTracking({ record: null, elsewhere: null });
    await renderBanner({ trips: RUNNING });

    expect(
      screen.getByText('A trip is running but its position is not being sent. Ask your school office to switch tracking on.'),
    ).toBeTruthy();
  });

  it('renders nothing when there is nothing to say', async () => {
    setTracking({ record: null, elsewhere: null });
    const { toJSON } = await renderBanner({ trips: [] });

    expect(toJSON()).toBeNull();
  });
});
