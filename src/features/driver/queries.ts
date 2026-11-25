// Driver reads. Daily class, keyed by the school, so a switch can never show another school's driver.
import { useQuery } from '@tanstack/react-query';

import { getDriverMe } from '../../api/driver';
import { tenantKey, userKey } from '../../api/queryKeys';
import { STALE_TIME } from '../../api/staleTime';
import { useSession } from '../../auth/session';

export const driverMeKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'driver', 'me') : userKey('driver-me', 'no-school');

/** The caller's driver profile, the school's tracking rules and the open session. */
export function useDriverMe() {
  const { tenantId } = useSession();
  return useQuery({
    queryKey: driverMeKey(tenantId),
    queryFn: getDriverMe,
    staleTime: STALE_TIME.daily,
    enabled: tenantId !== null,
  });
}
