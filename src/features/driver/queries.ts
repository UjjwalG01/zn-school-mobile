// Driver reads. Trips are Daily class (5 min, persisted), keyed by the school like every tenant query.
import { useQuery } from '@tanstack/react-query';

import { getDriverTrips } from '../../api/driver';
import { tenantKey, userKey } from '../../api/queryKeys';
import { STALE_TIME } from '../../api/staleTime';
import { useSession } from '../../auth/session';

export const driverTripsKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'driver', 'trips') : userKey('driver-trips', 'no-school');

/** Today's trips, plus a running one of an earlier day (backend BT1). */
export function useDriverTrips() {
  const { tenantId } = useSession();
  return useQuery({
    queryKey: driverTripsKey(tenantId),
    queryFn: getDriverTrips,
    staleTime: STALE_TIME.daily,
    enabled: tenantId !== null,
  });
}
