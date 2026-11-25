import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { ApiError, NETWORK_ERROR_CODE } from '../src/api/errors';
import { type DriverMe, getDriverMe } from '../src/api/driver';
import { getMe } from '../src/api/identity';
import { getMyPermissions, getMySchools } from '../src/api/tenancy';
import type { School } from '../src/api/types/tenancy';
import { meKey, myPermissionsKey, mySchoolsKey } from '../src/auth/queries';
import { getSession, resetSessionForTests, selectTenant, setShells, startSession } from '../src/auth/session';
import ResolveScreen from '../app/(context)/resolve';

const mockRedirect = jest.fn();
jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));
jest.mock('../src/api/identity');
jest.mock('../src/api/tenancy');
jest.mock('../src/api/driver');

const PROFILE: DriverMe = {
  driver: { id: 'd1', fullName: 'Ram Thapa', staffCode: 'DRV-01', ineligibleReason: null },
  today: '2026-11-25',
  modes: { trip: true, workingHours: false },
  gps: { intervalSeconds: 20, minDistanceMeters: 25, minAccuracyMeters: 50, maxEventAgeMinutes: 60 },
  workingHoursMaxMinutes: 480,
  vehicles: [],
  openSession: null,
};

const schoolWith = (modules: string[]): School => ({
  tenantId: 't1',
  name: 'Everest School',
  status: 'active',
  license: { status: 'active', tierName: null, validUntil: null, expiringSoon: false, modules },
});

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

/** Seeds the context queries (fresh, so nothing is fetched) and renders the gate once the store has settled. */
async function resolveWith(keys: string[], modules: string[], all = false) {
  client.setQueryData(meKey(), { id: 'u1' });
  client.setQueryData(mySchoolsKey(), [schoolWith(modules)]);
  client.setQueryData(myPermissionsKey('t1'), { all, keys });
  await render(<ResolveScreen />, { wrapper });
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  resetSessionForTests();
  startSession();
  selectTenant('t1');
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  // Unseeded reads stay pending, as on a slow network; nothing may reach the real API.
  jest.mocked(getMe).mockReturnValue(new Promise(() => undefined));
  jest.mocked(getMySchools).mockReturnValue(new Promise(() => undefined));
  jest.mocked(getMyPermissions).mockReturnValue(new Promise(() => undefined));
  jest.mocked(getDriverMe).mockReturnValue(new Promise(() => undefined));
});

afterEach(() => {
  client.clear();
  jest.clearAllMocks();
});

describe('resolve gate: driver shell', () => {
  it('sends a driver with the transport licence and a profile to /driver', async () => {
    jest.mocked(getDriverMe).mockResolvedValue(PROFILE);
    await resolveWith(['transport.trip.operate'], ['transport']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/driver'));
  });

  it('sends a driver key with a licence but no profile (null) to /use-web, never /driver', async () => {
    jest.mocked(getDriverMe).mockResolvedValue(null);
    await resolveWith(['transport.trip.operate'], ['transport']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/use-web'));
    expect(mockRedirect).not.toHaveBeenCalledWith('/driver');
  });

  it('without the transport licence: /use-web and no driver profile is asked for', async () => {
    await resolveWith(['transport.trip.operate'], ['academic']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/use-web'));
    expect(getDriverMe).not.toHaveBeenCalled();
  });

  it('a teacher with the driver key but no profile: /teacher, and only the teacher shell', async () => {
    jest.mocked(getDriverMe).mockResolvedValue(null);
    await resolveWith(['attendance.mark', 'transport.trip.operate'], ['transport']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/teacher'));
    expect(getSession().shells).toEqual(['teacher']);
  });

  it('a teacher who is also a driver: /teacher, with both shells offered', async () => {
    jest.mocked(getDriverMe).mockResolvedValue(PROFILE);
    await resolveWith(['attendance.mark', 'transport.trip.operate'], ['transport']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/teacher'));
    expect(getSession().shells).toEqual(['teacher', 'driver']);
  });

  it('holds the gate while the driver profile is still loading', async () => {
    await resolveWith(['transport.trip.operate'], ['transport']);
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(getDriverMe).toHaveBeenCalled();
  });

  it('a network error with no stored shell: the error screen with retry, not /use-web', async () => {
    jest.mocked(getDriverMe).mockRejectedValue(new ApiError(0, 'offline', NETWORK_ERROR_CODE));
    await resolveWith(['transport.trip.operate'], ['transport']);
    await waitFor(() => expect(getDriverMe).toHaveBeenCalled());
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
    expect(mockRedirect).not.toHaveBeenCalledWith('/use-web');
    expect(mockRedirect).not.toHaveBeenCalledWith('/driver');
    expect(await screen.findByText('Try again')).toBeTruthy();
  });

  it('a network error for a teacher who is also a driver still opens /teacher', async () => {
    jest.mocked(getDriverMe).mockRejectedValue(new ApiError(0, 'offline', NETWORK_ERROR_CODE));
    await resolveWith(['attendance.mark', 'transport.trip.operate'], ['transport']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/teacher'));
  });

  it('a network error keeps a stored driver shell: /driver', async () => {
    setShells(['driver'], 'driver');
    jest.mocked(getDriverMe).mockRejectedValue(new ApiError(0, 'offline', NETWORK_ERROR_CODE));
    await resolveWith(['transport.trip.operate'], ['transport']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/driver'));
  });

  it('all: true never asks for a driver profile', async () => {
    await resolveWith(['transport.trip.operate'], ['transport'], true);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/teacher'));
    expect(getDriverMe).not.toHaveBeenCalled();
    expect(mockRedirect).not.toHaveBeenCalledWith('/driver');
  });

  it('sends a teacher to /teacher', async () => {
    await resolveWith(['attendance.mark'], []);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/teacher'));
  });
});
