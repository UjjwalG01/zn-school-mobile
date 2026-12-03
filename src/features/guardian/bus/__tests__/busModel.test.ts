import type { BusAssignment, BusLive, BusTrip } from '../../../../api/transport';
import { busState, childStopId, mapPayload } from '../busModel';

const stop = (stopId: string, overrides: Partial<BusTrip['stops'][number]> = {}) => ({
  stopId,
  sequence: 1,
  name: `Stop ${stopId}`,
  latitude: 27.7,
  longitude: 85.3,
  plannedOffsetMinutes: 0,
  arrivedAt: null,
  ...overrides,
});

const trip = (overrides: Partial<BusTrip> = {}): BusTrip => ({
  id: 'trip-1',
  serviceDate: '2026-12-03',
  status: 'in_progress',
  tripType: 'regular',
  direction: 'pickup',
  plannedStart: '2026-12-03T02:00:00.000Z',
  plannedEnd: '2026-12-03T03:00:00.000Z',
  actualStart: '2026-12-03T02:05:00.000Z',
  actualEnd: null,
  cancelReason: null,
  routeName: 'Route A',
  vehicleName: 'Bus 1',
  vehicleRegistrationNo: 'BA 1 KHA 1',
  stops: [stop('s-a'), stop('s-b'), stop('s-c')],
  ...overrides,
});

const position = { latitude: 27.71, longitude: 85.31, headingDeg: null, capturedAt: '2026-12-03T02:10:00.000Z' };

const assignment = (overrides: Partial<BusAssignment> = {}): BusAssignment => ({
  validFrom: '2026-01-01',
  validTo: null,
  pickupRouteId: 'r1',
  pickupRouteName: 'Route A',
  pickupStopId: 's-a',
  pickupStopName: 'Stop s-a',
  dropRouteId: 'r2',
  dropRouteName: 'Route B',
  dropStopId: 's-c',
  dropStopName: 'Stop s-c',
  ...overrides,
});

describe('busState', () => {
  it('is none without a live read or without a running trip', () => {
    expect(busState(undefined)).toBe('none');
    expect(busState({ asOf: 'x', trip: null, tracking: 'online', position })).toBe('none');
  });

  it('is offline when tracking is offline, even with a position', () => {
    expect(busState({ asOf: 'x', trip: trip(), tracking: 'offline', position })).toBe('offline');
  });

  it('is waiting when there is no position yet', () => {
    expect(busState({ asOf: 'x', trip: trip(), tracking: 'waiting', position: null })).toBe('waiting');
  });

  it('is live when online with a position', () => {
    expect(busState({ asOf: 'x', trip: trip(), tracking: 'online', position })).toBe('live');
  });

  it('is stale when weak with a position', () => {
    expect(busState({ asOf: 'x', trip: trip(), tracking: 'weak', position })).toBe('stale');
  });
});

describe('childStopId', () => {
  it('is the drop stop on a drop run', () => {
    expect(childStopId(assignment(), { direction: 'drop' })).toBe('s-c');
  });

  it('is the pickup stop on a pickup run', () => {
    expect(childStopId(assignment(), { direction: 'pickup' })).toBe('s-a');
  });

  it('is the pickup stop when the direction is null', () => {
    expect(childStopId(assignment(), { direction: null })).toBe('s-a');
  });

  it('falls back to the other stop when the wanted one is null', () => {
    expect(childStopId(assignment({ dropStopId: null }), { direction: 'drop' })).toBe('s-a');
    expect(childStopId(assignment({ pickupStopId: null }), { direction: 'pickup' })).toBe('s-c');
  });

  it('is null without an assignment', () => {
    expect(childStopId(null, { direction: 'pickup' })).toBeNull();
  });
});

describe('mapPayload', () => {
  it('is null without a running trip', () => {
    expect(mapPayload(undefined, assignment())).toBeNull();
    expect(mapPayload({ asOf: 'x', trip: null }, assignment())).toBeNull();
  });

  it('keeps the stops in driving order and marks only the child stop', () => {
    const live: BusLive = { asOf: 'x', trip: trip(), tracking: 'online', position };
    const payload = mapPayload(live, assignment({ pickupStopId: 's-b' }));
    expect(payload?.stops.map((s) => s.name)).toEqual(['Stop s-a', 'Stop s-b', 'Stop s-c']);
    expect(payload?.stops.map((s) => s.mine)).toEqual([false, true, false]);
  });

  it('marks no stop when the child has no assignment', () => {
    const payload = mapPayload({ asOf: 'x', trip: trip(), tracking: 'online', position }, null);
    expect(payload?.stops.some((s) => s.mine)).toBe(false);
  });

  it('reads arrived from arrivedAt', () => {
    const live: BusLive = {
      asOf: 'x',
      trip: trip({ stops: [stop('s-a', { arrivedAt: '2026-12-03T02:20:00.000Z' }), stop('s-b')] }),
      tracking: 'online',
      position,
    };
    const payload = mapPayload(live, assignment());
    expect(payload?.stops.map((s) => s.arrived)).toEqual([true, false]);
  });

  it('draws no bus without a position', () => {
    const payload = mapPayload({ asOf: 'x', trip: trip(), tracking: 'waiting', position: null }, assignment());
    expect(payload?.bus).toBeNull();
  });

  it('is faded only when the state is not live', () => {
    expect(mapPayload({ asOf: 'x', trip: trip(), tracking: 'online', position }, assignment())?.faded).toBe(false);
    expect(mapPayload({ asOf: 'x', trip: trip(), tracking: 'weak', position }, assignment())?.faded).toBe(true);
    expect(mapPayload({ asOf: 'x', trip: trip(), tracking: 'offline', position }, assignment())?.faded).toBe(true);
  });
});
