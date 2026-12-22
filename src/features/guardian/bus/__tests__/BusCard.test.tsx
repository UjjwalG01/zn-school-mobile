import { render, screen, userEvent } from '@testing-library/react-native';

import type { BusTrip, ChildBus } from '../../../../api/transport';
import type { VisibilityContext } from '../../../types';
import { useVisibilityContext } from '../../../useVisibleFeatures';
import { BusCard } from '../BusCard';
import { useChildBus } from '../queries';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../../useVisibleFeatures', () => ({ useVisibilityContext: jest.fn() }));
jest.mock('../queries', () => ({ useChildBus: jest.fn() }));
let mockZone = 'Asia/Kathmandu';
jest.mock('../../../queries', () => ({
  useCalendar: () => 'gregorian',
  useTenantSettings: () => ({ data: { calendarPreference: 'gregorian', timezone: mockZone } }),
}));

const ctx = (overrides: Partial<VisibilityContext> = {}): VisibilityContext =>
  ({
    audience: 'guardian',
    tenantId: 't1',
    permissions: { all: false, keys: ['portal.transport.read'] },
    licenseModules: ['transport'],
    mobileModules: {},
    ...overrides,
  }) as VisibilityContext;

const TRIP = {
  id: 'trip-1',
  status: 'in_progress',
  direction: 'pickup',
  routeName: 'Route A',
  plannedStart: '2026-12-03T02:00:00.000Z',
  actualStart: null,
} as unknown as BusTrip;

const ASSIGNMENT = {
  pickupRouteName: 'Route A',
  pickupStopName: 'Gate Stop',
  dropRouteName: null,
  dropStopName: null,
} as ChildBus['assignment'];

const bus = (overrides: Partial<ChildBus> = {}): ChildBus => ({
  today: '2026-12-03',
  assignment: ASSIGNMENT,
  trips: [TRIP],
  ...overrides,
});

beforeEach(() => {
  mockZone = 'Asia/Kathmandu';
  jest.mocked(useVisibilityContext).mockReturnValue(ctx());
  jest.mocked(useChildBus).mockReturnValue({ data: bus() } as never);
});

afterEach(() => jest.clearAllMocks());

describe('BusCard visibility', () => {
  it('is hidden without the transport read permission', async () => {
    jest.mocked(useVisibilityContext).mockReturnValue(ctx({ permissions: { all: false, keys: [] } }));
    await render(<BusCard studentId="s1" />);
    expect(screen.queryByText('Bus')).toBeNull();
    expect(screen.queryByText('Track the bus')).toBeNull();
  });

  it('is hidden without the transport licence module', async () => {
    jest.mocked(useVisibilityContext).mockReturnValue(ctx({ licenseModules: [] }));
    await render(<BusCard studentId="s1" />);
    expect(screen.queryByText('Bus')).toBeNull();
    expect(screen.queryByText('Track the bus')).toBeNull();
  });
});

describe('BusCard content', () => {
  it('is hidden when the child has no assignment and no trips today', async () => {
    jest.mocked(useChildBus).mockReturnValue({ data: bus({ assignment: null, trips: [] }) } as never);
    await render(<BusCard studentId="s1" />);
    expect(screen.queryByText('Bus')).toBeNull();
  });

  it('shows the route, stop and a track button when visible', async () => {
    await render(<BusCard studentId="s1" />);
    expect(screen.getByText('Bus')).toBeTruthy();
    expect(screen.getByText('Pickup: Route A, stop Gate Stop')).toBeTruthy();
    await userEvent.press(screen.getByText('Track the bus'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/guardian/bus/[studentId]', params: { studentId: 's1' } });
  });

  it("shows the trip time in the school's zone, not the phone's", async () => {
    mockZone = 'Pacific/Kiritimati';
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 3, 3, 0));
    await render(<BusCard studentId="s1" />);
    now.mockRestore();
    expect(screen.getByText(/ · 16:00$/)).toBeTruthy();
  });

  it('asks for the bus only when visible', async () => {
    jest.mocked(useVisibilityContext).mockReturnValue(ctx({ licenseModules: [] }));
    await render(<BusCard studentId="s1" />);
    expect(useChildBus).toHaveBeenLastCalledWith('s1', false);
  });
});
