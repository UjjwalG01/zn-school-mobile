// Typed requests for /portal/driver/* (backend ENDPOINTS.md §7i; ADR-0099, ADR-0100). `tenantId` is attached by the client
// (selected school). The server finds the driver from the login; nothing here names one. Repeating a write is safe.
import { apiGet, apiPost } from './client';
import { ApiError, errorAction, NOT_A_DRIVER_CODE } from './errors';

export interface DriverSession {
  id: string;
  mode: 'trip' | 'working_hours';
  vehicleId: string;
  tripId: string | null;
  deviceLabel: string | null;
  startedAt: string;
  expiresAt: string;
  endedAt: string | null;
  endReason: string | null;
  lastCapturedAt: string | null;
  lastReceivedAt: string | null;
}

export interface DriverVehicle {
  id: string;
  name: string;
  registrationNo: string;
}

export interface DriverMe {
  driver: {
    id: string;
    fullName: string;
    staffCode: string;
    /** Why the driver may not drive today, or null. The server's words. */
    ineligibleReason: string | null;
  };
  /** The school's today, `YYYY-MM-DD`. */
  today: string;
  modes: { trip: boolean; workingHours: boolean };
  gps: {
    intervalSeconds: number;
    minDistanceMeters: number;
    minAccuracyMeters: number;
    maxEventAgeMinutes: number;
  };
  workingHoursMaxMinutes: number;
  /** What a working-hours session may be opened with today; empty while the school has that mode off. */
  vehicles: DriverVehicle[];
  openSession: DriverSession | null;
}

export interface DriverTripStop {
  stopId: string;
  sequence: number;
  name: string;
  plannedOffsetMinutes: number;
  arrivedAt: string | null;
}

export interface DriverTrip {
  id: string;
  serviceDate: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'aborted';
  tripType: 'regular' | 'special' | 'excursion' | 'other';
  /** Which way this run goes (ADR-0105); null on a two-way route when the school has not set it. Stops are already in its order. */
  direction: 'pickup' | 'drop' | null;
  /** `HH:MM` in the school's time zone. */
  departureTime: string;
  endTime: string;
  plannedStart: string;
  plannedEnd: string;
  startAllowedFrom: string;
  actualStart: string | null;
  actualEnd: string | null;
  cancelReason: string | null;
  notes: string | null;
  routeCode: string;
  routeName: string;
  vehicleName: string;
  vehicleRegistrationNo: string;
  stops: DriverTripStop[];
}

export interface DriverTripState {
  trip: DriverTrip;
  session: DriverSession | null;
}

/** One GPS reading. `sourceEventId` (uuid) makes sending it again harmless. */
export interface LocationPoint {
  sourceEventId: string;
  sequence: number;
  capturedAt: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  speedMps?: number | null;
  headingDeg?: number | null;
}

export interface IngestionResult {
  accepted: number;
  duplicates: number;
  /** Not taken: drop them. */
  rejected: { sourceEventId: string; reason: string }[];
  /** False: stop capturing. */
  sessionOpen: boolean;
}

/**
 * Null without a driver profile (or without the licence): an answer, not a failure, so it can be cached. The licence number and
 * its expiry are left out on purpose: no screen shows them, so they never reach the cache on disk.
 */
export async function getDriverMe(): Promise<DriverMe | null> {
  try {
    const { driver, ...rest } = await apiGet<DriverMe>('/portal/driver/me');
    const { id, fullName, staffCode, ineligibleReason } = driver;
    return { ...rest, driver: { id, fullName, staffCode, ineligibleReason } };
  } catch (error) {
    if (error instanceof ApiError && (error.errorCode === NOT_A_DRIVER_CODE || errorAction(error) === 'feature-denied')) return null;
    throw error;
  }
}

/** Today's trips, plus one of another day that can be started now or is still running (it must be completed before any start). */
export const getDriverTrips = () => apiGet<DriverTrip[]>('/portal/driver/trips');

const tripAction = (tripId: string, action: 'start' | 'complete', body?: object) =>
  apiPost<DriverTripState>(`/portal/driver/trips/${encodeURIComponent(tripId)}/${action}`, body);

export const startTrip = (tripId: string, deviceLabel?: string) => tripAction(tripId, 'start', { deviceLabel });

export const completeTrip = (tripId: string) => tripAction(tripId, 'complete');

/** Starts working hours on one of `me.vehicles`. */
export const openWorkingHours = (vehicleId: string, deviceLabel?: string) =>
  apiPost<DriverSession>('/portal/driver/sessions', { vehicleId, deviceLabel });

/** The open session on this phone instead of the one that started it. */
export const resumeSession = (sessionId: string, deviceLabel?: string) =>
  apiPost<DriverSession>(`/portal/driver/sessions/${encodeURIComponent(sessionId)}/resume`, { deviceLabel });

export const endSession = (sessionId: string) =>
  apiPost<DriverSession>(`/portal/driver/sessions/${encodeURIComponent(sessionId)}/end`);

/** 1 to 100 points of one session. */
export const sendLocations = (sessionId: string, points: LocationPoint[]) =>
  apiPost<IngestionResult>('/portal/driver/locations', { sessionId, points });
