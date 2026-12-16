import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import GuardianAttendanceScreen from '../AttendanceScreen';
import { GuardianChildProvider } from '../GuardianChildContext';
import { useGuardianAttendance, useGuardianStudents } from '../queries';
import { useSchoolTodayQuery } from '../../queries';

jest.mock('../queries', () => ({ useGuardianAttendance: jest.fn(), useGuardianStudents: jest.fn() }));
jest.mock('../../queries', () => ({
  useCalendar: () => 'gregorian',
  useSchoolTodayQuery: jest.fn(),
  useTenantSettings: () => ({ data: { currencyCode: null, calendarPreference: 'gregorian' } }),
}));

// The school's today comes from the API (B22): May 2031. The phone's month is not used, so a leak would show as a different month.
const SERVER_TODAY = '2031-05-17';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <GuardianChildProvider>{children}</GuardianChildProvider>
  </QueryClientProvider>
);

const mockAttendance = useGuardianAttendance as jest.Mock;
const mockStudents = useGuardianStudents as jest.Mock;
const mockToday = useSchoolTodayQuery as jest.Mock;

const CHILD = { studentId: 's1', fullName: 'Asha', isPrimary: true };

beforeEach(() => {
  jest.clearAllMocks();
  mockStudents.mockReturnValue({ data: [CHILD], error: null, isRefetching: false, refetch: jest.fn() });
  mockToday.mockReturnValue({ data: SERVER_TODAY, error: null, isRefetching: false, refetch: jest.fn() });
  mockAttendance.mockImplementation(() => ({
    data: { student: { id: 's1', fullName: 'Asha', admissionNumber: 'ADM-1' }, enrollments: [], statusLabels: {} },
    error: null,
    isRefetching: false,
    refetch: jest.fn(),
  }));
});

describe('guardian attendance month', () => {
  it("opens on the school's month, asking for that month's window", async () => {
    await render(<GuardianAttendanceScreen />, { wrapper });

    expect(screen.getByText('May 2031')).toBeTruthy();
    expect(mockAttendance).toHaveBeenLastCalledWith('s1', '2031-05');
    expect(mockAttendance.mock.calls.every(([, month]) => month === '2031-05')).toBe(true);
  });

  it('keeps Next disabled at the school month, and steps back from it', async () => {
    await render(<GuardianAttendanceScreen />, { wrapper });

    expect(screen.getByRole('button', { name: 'Next month', disabled: true })).toBeTruthy();

    await userEvent.press(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('April 2031')).toBeTruthy();
    expect(mockAttendance).toHaveBeenLastCalledWith('s1', '2031-04');
    expect(screen.getByRole('button', { name: 'Next month' })).toBeTruthy();
  });

  it('shows the loading state, not a month, until the school today is known', async () => {
    mockToday.mockReturnValue({ data: undefined, error: null, isRefetching: false, refetch: jest.fn() });
    await render(<GuardianAttendanceScreen />, { wrapper });

    expect(screen.queryByText(/2026/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next month' })).toBeNull();
    expect(mockAttendance).not.toHaveBeenCalledWith('s1', expect.any(String));
  });
});
