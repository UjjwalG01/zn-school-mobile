import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { countWaiting } from '../../features/driver/gps/queue';
import { resetTrackingForTests, setTracking } from '../../features/driver/gps/record';
import { flush } from '../../features/driver/gps/uploader';
import { logout } from '../logout';
import { unsentAfterLastTry, useSignOut } from '../useSignOut';

jest.mock('../logout', () => ({ logout: jest.fn(async () => undefined) }));
jest.mock('../../features/driver/gps/queue', () => ({ countWaiting: jest.fn(async () => undefined) }));
jest.mock('../../features/driver/gps/uploader', () => ({ flush: jest.fn(async () => undefined) }));

/** The sign-out chain is only mocked async calls; poll (bounded) until its Alert is up, then assert. */
async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
}
const untilAlert = () => until(() => signOutAlert() !== undefined);

const UNSENT = '3 positions of the bus have not been sent yet and will be lost. Sign out anyway?';

const signOutAlert = () => jest.mocked(Alert.alert).mock.calls.find(([title]) => title === 'Sign out?');


/** Renders the hook through a probe component and returns the sign-out function it gives. */
async function renderSignOut(): Promise<() => void> {
  let signOut: () => void = () => undefined;
  function Probe() {
    signOut = useSignOut();
    return null;
  }
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <Probe />
    </QueryClientProvider>,
  );
  return () => signOut();
}

beforeEach(() => {
  resetTrackingForTests();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('unsentAfterLastTry', () => {
  it('returns 0 and does not flush when nothing waits', async () => {
    jest.mocked(countWaiting).mockImplementation(async () => setTracking({ waiting: 0 }));

    await expect(unsentAfterLastTry()).resolves.toBe(0);

    expect(flush).not.toHaveBeenCalled();
  });

  it('flushes when points wait, then returns the recounted number', async () => {
    let calls = 0;
    jest.mocked(countWaiting).mockImplementation(async () => setTracking({ waiting: calls++ === 0 ? 2 : 1 }));

    await expect(unsentAfterLastTry()).resolves.toBe(1);

    expect(flush).toHaveBeenCalledTimes(1);
    expect(countWaiting).toHaveBeenCalledTimes(2);
  });
});

describe('useSignOut', () => {
  it('signs out at once when nothing waits, with no alert', async () => {
    jest.mocked(countWaiting).mockImplementation(async () => setTracking({ waiting: 0 }));
    const signOut = await renderSignOut();

    signOut();

    await until(() => jest.mocked(logout).mock.calls.length > 0);
    expect(logout).toHaveBeenCalledTimes(1);
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('asks with the unsent count and does not log out until the destructive button runs', async () => {
    jest.mocked(countWaiting).mockImplementation(async () => setTracking({ waiting: 3 }));
    const signOut = await renderSignOut();

    signOut();
    await untilAlert();
    expect(signOutAlert()![1]).toBe(UNSENT);
    expect(logout).not.toHaveBeenCalled();

    const buttons = signOutAlert()![2] as { text: string; onPress?: () => void }[];
    buttons.find((button) => button.text === "Sign out")!.onPress!();

    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('cancel does not log out', async () => {
    jest.mocked(countWaiting).mockImplementation(async () => setTracking({ waiting: 3 }));
    const signOut = await renderSignOut();

    signOut();

    await untilAlert();
    const buttons = signOutAlert()![2] as { text: string; style?: string; onPress?: () => void }[];
    expect(buttons.find((button) => button.style === 'cancel')!.onPress).toBeUndefined();

    await act(async () => {});
    expect(logout).not.toHaveBeenCalled();
  });
});
