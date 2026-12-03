// Trip labels shared by the driver and guardian shells (neither may import the other's feature code: the isolation tests).
import type { BusTripStatus } from '../../api/transport';
import type { BadgeTone } from '../../components/StatusBadge';
import { type MessageKey, t } from '../../i18n';

/** "Route · Pickup" or "Route · Drop" (ADR-0105); the route alone when the direction is not set. */
export const routeTitle = (trip: { routeName: string; direction: 'pickup' | 'drop' | null }) =>
  trip.direction ? `${trip.routeName} · ${t(`driver.direction.${trip.direction}`)}` : trip.routeName;

export const TRIP_STATUS: Record<BusTripStatus, { label: MessageKey; tone: BadgeTone }> = {
  scheduled: { label: 'driver.status.scheduled', tone: 'neutral' },
  in_progress: { label: 'driver.status.in_progress', tone: 'success' },
  completed: { label: 'driver.status.completed', tone: 'neutral' },
  cancelled: { label: 'driver.status.cancelled', tone: 'danger' },
  aborted: { label: 'driver.status.aborted', tone: 'danger' },
};
