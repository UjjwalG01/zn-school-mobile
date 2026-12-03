// Pure rules of the guardian bus view (TRANSPORT_GUARDIAN_PLAN §6c): which state the screen shows, which stop is the child's, and
// what the map page draws.
import type { BusAssignment, BusLive, BusTrip } from '../../../api/transport';

export type BusState = 'none' | 'waiting' | 'live' | 'stale' | 'offline';

/** From the server's `tracking` (its receipt time, never the phone's clock): no running trip, no point yet, fresh, weak, lost. */
export function busState(live: BusLive | undefined): BusState {
  if (!live?.trip) return 'none';
  if (live.tracking === 'offline') return 'offline';
  if (!live.position) return 'waiting';
  return live.tracking === 'weak' ? 'stale' : 'live';
}

/** The child's stop on this trip: the drop stop on a drop run, else the pickup stop (a null direction serves both). */
export function childStopId(assignment: BusAssignment | null, trip: Pick<BusTrip, 'direction'>): string | null {
  if (!assignment) return null;
  return trip.direction === 'drop'
    ? (assignment.dropStopId ?? assignment.pickupStopId)
    : (assignment.pickupStopId ?? assignment.dropStopId);
}

export interface MapPayload {
  stops: { lat: number; lng: number; name: string; mine: boolean; arrived: boolean }[];
  bus: { lat: number; lng: number } | null;
  faded: boolean;
}

/** What the WebView draws: the stops in driving order, the child's stop marked, the bus (faded when the position is not fresh). */
export function mapPayload(live: BusLive | undefined, assignment: BusAssignment | null): MapPayload | null {
  const trip = live?.trip;
  if (!trip) return null;
  const mine = childStopId(assignment, trip);
  const state = busState(live);
  return {
    stops: trip.stops.map((stop) => ({
      lat: stop.latitude,
      lng: stop.longitude,
      name: stop.name,
      mine: stop.stopId === mine,
      arrived: stop.arrivedAt !== null,
    })),
    bus: live?.position ? { lat: live.position.latitude, lng: live.position.longitude } : null,
    faded: state !== 'live',
  };
}
