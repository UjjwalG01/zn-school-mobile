import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import GuardianNoticesScreen from '../NoticesScreen';
import { useGuardianNotices } from '../queries';

jest.mock('../queries', () => ({ useGuardianNotices: jest.fn() }));
jest.mock('../../queries', () => ({
  useCalendar: () => 'gregorian',
  useTenantSettings: () => ({ data: { calendarPreference: 'gregorian', timezone: 'Asia/Kathmandu' } }),
}));

const NOTICE = {
  id: 'n1',
  title: 'Parent meeting',
  body: 'The meeting is on Friday at 10 am.',
  publishedAt: '2026-12-01T04:00:00.000Z',
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('guardian notices', () => {
  it('opens a notice in place: its label carries the body, and it reads as expanded', async () => {
    jest.mocked(useGuardianNotices).mockReturnValue({
      data: { rows: [NOTICE], total: 1 },
      isRefetching: false,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useGuardianNotices>);
    await render(<GuardianNoticesScreen />, { wrapper });

    expect(screen.getByRole('button', { name: 'Parent meeting' }).props.accessibilityState).toEqual({ expanded: false });

    await fireEvent.press(screen.getByRole('button', { name: 'Parent meeting' }));

    const open = screen.getByRole('button', { name: 'Parent meeting. The meeting is on Friday at 10 am.' });
    expect(open.props.accessibilityState).toEqual({ expanded: true });
  });
});
