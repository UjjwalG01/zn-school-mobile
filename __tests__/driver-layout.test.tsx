import { render } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { resetSessionForTests, selectTenant, setShells, startSession } from '../src/auth/session';
import DriverLayout from '../app/driver/_layout';

// The follow hook needs a QueryClientProvider and the native location modules; its own test covers it.
jest.mock('../src/features/driver/gps/useFollowTracking', () => ({ useFollowTracking: jest.fn() }));

const mockScreens: string[] = [];
const mockRedirect = jest.fn();
jest.mock('expo-router', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Tabs = ({ children }: { children: ReactNode }) => createElement(View, null, children);
  Tabs.Screen = function MockTabsScreen({ name }: { name: string }) {
    mockScreens.push(name);
    return null;
  };
  return {
    Tabs,
    Redirect: ({ href }: { href: string }) => {
      mockRedirect(href);
      return null;
    },
  };
});

beforeEach(() => {
  resetSessionForTests();
  mockScreens.length = 0;
  startSession();
  selectTenant('t1');
});

afterEach(() => jest.clearAllMocks());

describe('driver tab layout', () => {
  it('redirects to /resolve when the active shell is not the driver shell', async () => {
    setShells(['teacher', 'driver'], 'teacher');
    await render(<DriverLayout />);

    expect(mockRedirect).toHaveBeenCalledWith('/resolve');
    expect(mockScreens).toEqual([]);
  });

  it('shows the Trips and Profile tabs on the driver shell', async () => {
    setShells(['teacher', 'driver'], 'driver');
    await render(<DriverLayout />);

    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockScreens).toEqual(['index', 'profile']);
  });
});
