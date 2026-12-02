import { useState } from 'react';
import { Alert, View } from 'react-native';

import { useSchoolSwitch } from '../auth/useSchoolSwitch';
import { unsentAfterLastTry, useSignOutNow } from '../auth/useSignOut';
import { getTracking } from '../features/driver/gps/record';
import { t } from '../i18n';
import { useTheme } from '../theme/useTheme';
import { Button } from './Button';

/** While the bus position is sent, neither is allowed: the trip or working hours end first (TRANSPORT_DRIVER_PLAN §4.5, P5-5). */
function refusedWhileTracking(): boolean {
  if (!getTracking().record?.on) return false;
  Alert.alert(t('driver.leave.title'), t('driver.leave.body'));
  return true;
}

/**
 * "Switch school" (only with more than one school) and "Sign out", on the account screen. Sign out is a
 * quiet link (as on the school-context screens) and asks first: it wipes the session and the cached data,
 * and names the bus positions still on the phone, which go with it (after one more try to send them).
 */
export function AccountActions() {
  const { spacing } = useTheme();
  const { canSwitch, openPicker } = useSchoolSwitch();
  const signOut = useSignOutNow();
  // The last try to send can take a while (20 s a request at most).
  const [sending, setSending] = useState(false);
  const confirmSignOut = async () => {
    if (refusedWhileTracking()) return;
    setSending(true);
    let waiting = 0;
    try {
      waiting = await unsentAfterLastTry();
    } finally {
      setSending(false);
    }
    Alert.alert(t('shell.signOutTitle'), waiting > 0 ? t('driver.leave.unsent', { count: waiting }) : t('shell.signOutBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.signOut'), style: 'destructive', onPress: signOut },
    ]);
  };
  return (
    <View style={{ gap: spacing.sm }}>
      {canSwitch ? (
        <Button title={t('shell.switchSchool')} variant="link" onPress={() => refusedWhileTracking() || openPicker()} />
      ) : null}
      <Button title={t('common.signOut')} variant="primary" loading={sending} onPress={() => void confirmSignOut()} />
    </View>
  );
}
