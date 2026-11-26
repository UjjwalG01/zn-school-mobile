import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useDriverMe } from '../../../auth/queries';
import { useSession } from '../../../auth/session';

const THROTTLE_MS = 60_000;

/** Asks the server what is open when the driver shell opens and when the app comes back (at most once a minute); no timer. */
export function useFollowTracking(): void {
  const { tenantId } = useSession();
  const { refetch } = useDriverMe(tenantId, false);

  useEffect(() => {
    if (!tenantId) return undefined;
    let askedAt = 0;
    const ask = () => {
      if (Date.now() - askedAt < THROTTLE_MS) return;
      askedAt = Date.now();
      void refetch();
    };
    ask();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') ask();
    });
    return () => subscription.remove();
  }, [refetch, tenantId]);
}
