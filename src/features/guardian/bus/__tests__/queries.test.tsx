import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import type { ReactNode } from 'react';

import { tenantKey } from '../../../../api/queryKeys';
import { getChildBusLive } from '../../../../api/transport';
import { useSession } from '../../../../auth/session';
import { BUS_POLL_MS, useChildBusLive } from '../queries';

jest.mock('../../../../api/transport', () => ({ getChildBus: jest.fn(), getChildBusLive: jest.fn() }));
jest.mock('../../../../auth/session', () => ({ useSession: jest.fn() }));

let mockFocused = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));

let appListener: ((state: AppStateStatus) => void) | null = null;
const remove = jest.fn();

const LIVE = { asOf: '2026-12-03T02:00:00.000Z', trip: null };

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

const emit = (state: AppStateStatus) => act(() => appListener?.(state));

beforeEach(() => {
  jest.useFakeTimers();
  mockFocused = true;
  appListener = null;
  // The jest preset leaves AppState.currentState undefined; a real app starts active in the foreground.
  Object.defineProperty(AppState, "currentState", { value: "active", configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: (s: AppStateStatus) => void) => {
    appListener = listener;
    return { remove };
  }) as never);
  jest.mocked(useSession).mockReturnValue({ tenantId: 't1' } as never);
  jest.mocked(getChildBusLive).mockResolvedValue(LIVE);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  client.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe('useChildBusLive polling', () => {
  it('polls every 10 s while focused and in the foreground', async () => {
    await renderHook(() => useChildBusLive('stu-1'), { wrapper });
    await act(async () => {});
    expect(getChildBusLive).toHaveBeenCalledTimes(1);

    await act(async () => jest.advanceTimersByTime(BUS_POLL_MS));
    expect(getChildBusLive).toHaveBeenCalledTimes(2);
    expect(getChildBusLive).toHaveBeenLastCalledWith('stu-1');
  });

  it('never asks the server when the screen is not focused', async () => {
    mockFocused = false;
    await renderHook(() => useChildBusLive('stu-1'), { wrapper });
    await act(async () => jest.advanceTimersByTime(BUS_POLL_MS * 3));
    expect(getChildBusLive).not.toHaveBeenCalled();
  });

  it('stops polling when the app goes to the background', async () => {
    await renderHook(() => useChildBusLive('stu-1'), { wrapper });
    await act(async () => {});
    expect(getChildBusLive).toHaveBeenCalledTimes(1);

    await emit('background');
    await act(async () => jest.advanceTimersByTime(BUS_POLL_MS * 3));
    expect(getChildBusLive).toHaveBeenCalledTimes(1);
  });
});

describe('useChildBusLive refreshes the bus summary (fix E)', () => {
  it('re-reads the summary on the first read, when the trip changes and when it ends, not on a same-status poll', async () => {
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const summaryKey = tenantKey('t1', 'guardian', 'stu-1', 'bus');
    jest.mocked(getChildBusLive)
      .mockResolvedValueOnce({ ...LIVE, trip: { id: 'trip-1', status: 'scheduled' } } as never)
      .mockResolvedValueOnce({ ...LIVE, trip: { id: 'trip-1', status: 'in_progress' } } as never)
      .mockResolvedValueOnce(LIVE as never)
      .mockResolvedValue(LIVE as never);

    // react-query delivers each result on a 0 ms timer, so each step advances the poll and then flushes that delivery.
    const tick = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
    await renderHook(() => useChildBusLive('stu-1'), { wrapper });
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    expect(invalidate).toHaveBeenLastCalledWith({ queryKey: summaryKey, exact: true });

    await tick(BUS_POLL_MS);
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2));

    await tick(BUS_POLL_MS);
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(3));

    await tick(BUS_POLL_MS);
    await tick(BUS_POLL_MS);
    expect(invalidate).toHaveBeenCalledTimes(3);
  });
});
