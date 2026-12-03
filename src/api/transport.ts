// Typed requests for /portal/guardian/transport/* (backend ENDPOINTS.md §7i guardian rows; ADR-0100 D5). `tenantId` is attached by
// the client. The server proves the guardian link on every call: another child is 403.
import { apiGet } from './client';

export type BusTripStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'aborted';
export type BusTracking = 'waiting' | 'online' | 'weak' | 'offline';

export interface BusStop {
  stopId: string;
  sequence: number;
  name: string;
  latitude: number;
  longitude: number;
  plannedOffsetMinutes: number;
  arrivedAt: string | null;
}

export interface BusTrip {
  id: string;
  serviceDate: string;
  status: BusTripStatus;
  tripType: string;
  /** ADR-0105; null on a two-way route when the school has not set it. Stops are already in driving order. */
  direction: 'pickup' | 'drop' | null;
  plannedStart: string;
  plannedEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  cancelReason: string | null;
  routeName: string;
  vehicleName: string;
  vehicleRegistrationNo: string;
  stops: BusStop[];
}

export interface BusAssignment {
  validFrom: string;
  validTo: string | null;
  pickupRouteId: string | null;
  pickupRouteName: string | null;
  pickupStopId: string | null;
  pickupStopName: string | null;
  dropRouteId: string | null;
  dropRouteName: string | null;
  dropStopId: string | null;
  dropStopName: string | null;
}

export interface ChildBus {
  today: string;
  assignment: BusAssignment | null;
  trips: BusTrip[];
}

export interface BusLive {
  asOf: string;
  trip: BusTrip | null;
  tracking?: BusTracking;
  position?: { latitude: number; longitude: number; headingDeg: number | null; capturedAt: string } | null;
}

const base = (studentId: string) => `/portal/guardian/transport/students/${encodeURIComponent(studentId)}`;

/** The child's open assignment and today's trips that carry the child. */
export const getChildBus = (studentId: string) => apiGet<ChildBus>(base(studentId));

/** The child's running trip and the bus position, polled every 10 s while the bus screen is open (ADR-0099 D6). */
export const getChildBusLive = (studentId: string) => apiGet<BusLive>(`${base(studentId)}/live`);
