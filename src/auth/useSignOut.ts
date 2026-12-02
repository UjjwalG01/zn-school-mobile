import { useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { countWaiting } from '../features/driver/gps/queue';
import { getTracking } from '../features/driver/gps/record';
import { flush } from '../features/driver/gps/uploader';
import { t } from '../i18n';
import { logout } from './logout';

/**
 * Bus positions still on the phone after one more try to send them (TRANSPORT_DRIVER_PLAN §4.5); a sign-out wipes them. The
 * count in memory starts at 0 after a restart, so it is read from disk first; nothing waiting means no request at all.
 */
export async function unsentAfterLastTry(): Promise<number> {
  await countWaiting().catch(() => undefined);
  if (getTracking().waiting === 0) return 0;
  await flush();
  await countWaiting().catch(() => undefined);
  return getTracking().waiting;
}

/** Signs out at once, for a caller that has already asked (revokes the refresh token, then wipes everything local). */
export function useSignOutNow(): () => void {
  const queryClient = useQueryClient();
  return () => void logout(queryClient);
}

/**
 * The sign-out of the context screens (school blocked, no driver profile any more, no school). It asks only when bus positions
 * would be lost, so none go unseen. Tracking does not refuse it here: the driver could not reach the trip to end it.
 */
export function useSignOut(): () => void {
  const signOutNow = useSignOutNow();
  return () =>
    void unsentAfterLastTry().then((waiting) => {
      if (waiting === 0) return signOutNow();
      Alert.alert(t('shell.signOutTitle'), t('driver.leave.unsent', { count: waiting }), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.signOut'), style: 'destructive', onPress: signOutNow },
      ]);
    });
}
