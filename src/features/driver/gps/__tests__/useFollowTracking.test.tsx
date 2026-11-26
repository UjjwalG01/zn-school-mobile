import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { resetSessionForTests, selectTenant, startSession } from '../../../../auth/session';
import { useFollowTracking } from '../useFollowTracking';

const mockRefetch = jest.fn();
jest.mock('../../../../auth/queries', () => ({
  useDriverMe: () => ({ refetch: mockRefetch }),
}));

const T0 = Date.parse('2026-11-25T10:00:00.000Z');
let clock = T0;
let listeners: ((state: AppStateStatus) => void)[] = [];
const remove = jest.fn();

const emit = (state: AppStateStatus) => act(async () => listeners.forEach((listener) => listener(state)));

beforeEach(() => {
  clock = T0;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  listeners = [];
  remove.mockClear();
  mockRefetch.mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (state: AppStateStatus) => void) => {
    listeners.push(listener);
    return { remove };
  }) as never);
  jest.mocked(AppState.addEventListener).mockClear();
  resetSessionForTests();
  startSession();
  selectTenant('t1');
});

afterEach(() => jest.restoreAllMocks());

describe('useFollowTracking', () => {
  it('asks the server when the shell opens', async () => {
    await renderHook(() => useFollowTracking());
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('does not ask again on "active" within 60 s', async () => {
    await renderHook(() => useFollowTracking());
    clock += 30_000;
    await emit('active');
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('asks again on "active" after 60 s', async () => {
    await renderHook(() => useFollowTracking());
    clock += 61_000;
    await emit('active');
    expect(mockRefetch).toHaveBeenCalledTimes(2);
  });

  it('does not ask on "background"', async () => {
    await renderHook(() => useFollowTracking());
    clock += 61_000;
    await emit('background');
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('removes its app-state subscription on unmount', async () => {
    const { unmount } = await renderHook(() => useFollowTracking());
    expect(remove).not.toHaveBeenCalled();
    await unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a selected school', async () => {
    resetSessionForTests();
    startSession();

    await renderHook(() => useFollowTracking());
    await emit('active');

    expect(mockRefetch).not.toHaveBeenCalled();
    expect(AppState.addEventListener).not.toHaveBeenCalled();
  });
});
