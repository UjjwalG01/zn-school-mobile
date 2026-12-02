import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { useSchoolSwitch } from '../../auth/useSchoolSwitch';
import { unsentAfterLastTry, useSignOutNow } from '../../auth/useSignOut';
import { resetTrackingForTests, setTracking, type TrackingRecord } from '../../features/driver/gps/record';
import { AccountActions } from '../AccountActions';

const mockSignOut = jest.fn();
const mockOpenPicker = jest.fn();
let mockCanSwitch = false;
jest.mock('../../auth/useSignOut', () => ({ unsentAfterLastTry: jest.fn(), useSignOutNow: jest.fn() }));
jest.mock('../../auth/useSchoolSwitch', () => ({ useSchoolSwitch: jest.fn() }));

const RECORD: TrackingRecord = {
  tenantId: 't1',
  sessionId: 'S1',
  tripId: 'T1',
  mode: 'trip',
  expiresAt: '2026-11-25T22:00:00.000Z',
  gps: { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 },
  on: true,
};

/** The Alert that asks to sign out (the second one, after the tracking refusal, is the other title). */
const signOutAlert = () => jest.mocked(Alert.alert).mock.calls.find(([title]) => title === 'Sign out?');

beforeEach(() => {
  mockCanSwitch = false;
  resetTrackingForTests();
  jest.mocked(useSignOutNow).mockReturnValue(mockSignOut);
  jest.mocked(unsentAfterLastTry).mockResolvedValue(0);
  jest.mocked(useSchoolSwitch).mockImplementation(() => ({ canSwitch: mockCanSwitch, openPicker: mockOpenPicker }) as never);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('account actions while the bus position is sent', () => {
  it('refuses sign-out with the tracking alert', async () => {
    setTracking({ record: RECORD });
    await render(<AccountActions />);

    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));

    expect(Alert.alert).toHaveBeenCalledWith('Tracking is on', 'Complete the trip or end working hours first.');
    expect(unsentAfterLastTry).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalledWith('Sign out?', expect.anything(), expect.anything());
  });

  it('refuses switching school with the same tracking alert', async () => {
    mockCanSwitch = true;
    setTracking({ record: RECORD });
    await render(<AccountActions />);

    fireEvent.press(screen.getByRole('button', { name: 'Switch school' }));

    expect(Alert.alert).toHaveBeenCalledWith('Tracking is on', 'Complete the trip or end working hours first.');
    expect(mockOpenPicker).not.toHaveBeenCalled();
  });
});

describe('sign-out confirmation', () => {
  it('names the positions still on the phone when there are some', async () => {
    jest.mocked(unsentAfterLastTry).mockResolvedValue(3);
    await render(<AccountActions />);

    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(signOutAlert()).toBeTruthy());
    expect(unsentAfterLastTry).toHaveBeenCalledTimes(1);
    expect(signOutAlert()![1]).toBe('3 positions of the bus have not been sent yet and will be lost. Sign out anyway?');
  });

  it('shows the normal body when no position waits', async () => {
    await render(<AccountActions />);

    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(signOutAlert()).toBeTruthy());
    expect(signOutAlert()![1]).toBe('You will need to sign in again to use the app.');
  });

  it('shows the sign-out button as busy while the last try to send is pending', async () => {
    let finish!: () => void;
    jest.mocked(unsentAfterLastTry).mockImplementationOnce(() => new Promise<number>((resolve) => (finish = () => resolve(0))));
    await render(<AccountActions />);

    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign out' }).props.accessibilityState).toMatchObject({ busy: true }));
    expect(signOutAlert()).toBeUndefined();

    finish();
    await waitFor(() => expect(signOutAlert()).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Sign out' }).props.accessibilityState).toMatchObject({ busy: false });
  });

  it('signs out when the driver confirms', async () => {
    await render(<AccountActions />);

    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(signOutAlert()).toBeTruthy());

    const buttons = signOutAlert()![2] as { text: string; onPress?: () => void }[];
    buttons.find((button) => button.text === 'Sign out')!.onPress!();

    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});
