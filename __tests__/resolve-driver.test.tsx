import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { getMe } from '../src/api/identity';
import { getMyPermissions, getMySchools } from '../src/api/tenancy';
import type { School } from '../src/api/types/tenancy';
import { meKey, myPermissionsKey, mySchoolsKey } from '../src/auth/queries';
import { resetSessionForTests, selectTenant, startSession } from '../src/auth/session';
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
async function resolveWith(keys: string[], modules: string[]) {
  client.setQueryData(meKey(), { id: 'u1' });
  client.setQueryData(mySchoolsKey(), [schoolWith(modules)]);
  client.setQueryData(myPermissionsKey('t1'), { all: false, keys });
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
});

afterEach(() => {
  client.clear();
  jest.clearAllMocks();
});

describe('resolve gate: driver shell', () => {
  it('sends a driver with the transport licence to /driver', async () => {
    await resolveWith(['transport.trip.operate'], ['transport']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/driver'));
  });

  it('sends the same driver without the transport licence to /use-web', async () => {
    await resolveWith(['transport.trip.operate'], ['academic']);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/use-web'));
    expect(mockRedirect).not.toHaveBeenCalledWith('/driver');
  });

  it('sends a teacher to /teacher', async () => {
    await resolveWith(['attendance.mark'], []);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith('/teacher'));
  });
});
