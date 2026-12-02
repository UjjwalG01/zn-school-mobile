import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { Linking, Platform, StyleSheet } from 'react-native';

import type { DriverMe, DriverSession, DriverTrip } from '../../../api/driver';
import { driverMeKey } from '../../../auth/queries';
import { resetSessionForTests, selectTenant } from '../../../auth/session';
import { palettes } from '../../../theme/tokens';
import { resetTrackingForTests, type TrackingRecord, type TrackingProblem, setTracking } from '../gps/record';
import { continueHere } from '../actions';
import { TrackingBanner } from '../TrackingBanner';

jest.mock('../actions', () => ({ continueHere: jest.fn(async () => true) }));
jest.mock('expo-location', () => ({ enableNetworkProviderAsync: jest.fn(async () => undefined) }));

const ORIGINAL_OS = Platform.OS;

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
  Platform.OS = ORIGINAL_OS;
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
    ['failed', 'The position could not be read. Press Try again; if this stays, close the app and open it again.', false],
    ['clock', "This phone's time is wrong, so its positions are refused. Set the time automatically in the settings.", true],
  ])('shows the %s problem and offers the settings only where the driver fixes it there', async (problem, text, settings) => {
    // Android texts: the iOS services-off text is tested below.
    Platform.OS = 'android';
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

/** True when the rendered tree holds a 12pt view painted in the success colour (the banner's dot). */
const hasGreenDot = (node: unknown): boolean => {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(hasGreenDot);
  const { props, children } = node as { props?: { style?: unknown }; children?: unknown };
  const style = StyleSheet.flatten(props?.style as never) as { width?: number; backgroundColor?: string } | undefined;
  return (style?.width === 12 && style.backgroundColor === palettes.light.success) || hasGreenDot(children);
};

describe('tracking banner: fixing a problem from here', () => {
  it.each<[TrackingProblem, boolean, boolean]>([
    ['services-off', true, false],
    ['failed', false, true],
    ['permission', false, false],
    ['precise-off', false, false],
    ['clock', false, false],
  ])('%s: "Switch location on" shown %s, "Try again" shown %s', async (problem, switchOn, tryAgain) => {
    Platform.OS = 'android';
    setTracking({ record: RECORD, problem });
    await renderBanner();

    expect(screen.queryByRole('button', { name: 'Switch location on' }) !== null).toBe(switchOn);
    expect(screen.queryByRole('button', { name: 'Try again' }) !== null).toBe(tryAgain);
  });

  it('"Try again" asks for the driver profile to be read again', async () => {
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    setTracking({ record: RECORD, problem: 'failed' });
    await renderBanner();

    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: driverMeKey('t1') });
  });

  it('on Android, "Switch location on" enables the network provider, then asks again', async () => {
    Platform.OS = 'android';
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const openSettings = jest.spyOn(Linking, 'openSettings');
    setTracking({ record: RECORD, problem: 'services-off' });
    await renderBanner();

    fireEvent.press(screen.getByRole('button', { name: 'Switch location on' }));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: driverMeKey('t1') }));
    expect(Location.enableNetworkProviderAsync).toHaveBeenCalledTimes(1);
    expect(openSettings).not.toHaveBeenCalled();
    openSettings.mockRestore();
  });

  it('on iOS, services-off shows the iOS text and one "Open settings" button, which asks again', async () => {
    Platform.OS = 'ios';
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    setTracking({ record: RECORD, problem: 'services-off' });
    await renderBanner();

    expect(
      screen.getByText(
        'Location Services is switched off on this iPhone. Press Open settings, go back to the first page of Settings, then Privacy & Security → Location Services, and switch it on.',
      ),
    ).toBeTruthy();
    // services-off is not in IN_SETTINGS: the banner's own button is the only "Open settings".
    expect(screen.getAllByRole('button', { name: 'Open settings' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Switch location on' })).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Open settings' }));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: driverMeKey('t1') }));
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(Location.enableNetworkProviderAsync).not.toHaveBeenCalled();
    openSettings.mockRestore();
  });

  it('still asks again when enabling the network provider is rejected', async () => {
    Platform.OS = 'android';
    jest.mocked(Location.enableNetworkProviderAsync).mockRejectedValueOnce(new Error('denied'));
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    setTracking({ record: RECORD, problem: 'services-off' });
    await renderBanner();

    fireEvent.press(screen.getByRole('button', { name: 'Switch location on' }));

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: driverMeKey('t1') }));
  });

  it('tracking on with no problem: the text and the success dot are shown', async () => {
    setTracking({ record: RECORD, problem: null });
    const { toJSON } = await renderBanner();

    expect(screen.getByText('The position of the bus is being sent.')).toBeTruthy();
    expect(hasGreenDot(toJSON())).toBe(true);
  });
});
