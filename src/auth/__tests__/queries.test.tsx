import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { type DriverMe, getDriverMe } from '../../api/driver';
import { ApiError } from '../../api/errors';
import { followMe } from '../../features/driver/gps/controller';
import { useDriverMe } from '../queries';

jest.mock('../../api/driver');
jest.mock('../../api/identity');
jest.mock('../../api/tenancy');
jest.mock('../../features/driver/gps/controller', () => ({ followMe: jest.fn(async () => undefined) }));

const PROFILE: DriverMe = {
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
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.mocked(followMe).mockClear();
});

describe('useDriverMe and the phone tracking', () => {
  it('hands the answer to followMe with the time the request was sent, before it was answered', async () => {
    let answeredAt = 0;
    jest.mocked(getDriverMe).mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      answeredAt = Date.now();
      return PROFILE;
    });

    await renderHook(() => useDriverMe('t1'), { wrapper });

    await waitFor(() => expect(followMe).toHaveBeenCalledWith('t1', PROFILE, expect.any(Number)));
    const askedAt = jest.mocked(followMe).mock.calls[0]![2];
    expect(askedAt).toBeLessThanOrEqual(answeredAt);
  });

  it('hands over no profile too (null)', async () => {
    jest.mocked(getDriverMe).mockResolvedValueOnce(null);

    await renderHook(() => useDriverMe('t1'), { wrapper });

    await waitFor(() => expect(followMe).toHaveBeenCalledWith('t1', null, expect.any(Number)));
  });

  it('does not call followMe when the request fails', async () => {
    jest.mocked(getDriverMe).mockRejectedValueOnce(new ApiError(500, 'boom', 'X'));

    const { result } = await renderHook(() => useDriverMe('t1'), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(followMe).not.toHaveBeenCalled();
  });
});
