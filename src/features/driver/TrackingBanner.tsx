// What the phone does with the bus position, on every driver screen (TRANSPORT_DRIVER_PLAN §4.3): sending, why it cannot, open on
// another phone, or a running trip whose tracking is off.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import type { DriverMe, DriverTrip } from '../../api/driver';
import { useSession } from '../../auth/session';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { type MessageKey, t } from '../../i18n';
import { useTheme } from '../../theme/useTheme';
import { continueHere } from './actions';
import { type TrackingProblem, useTracking } from './gps/record';

const PROBLEM_TEXT: Record<TrackingProblem, MessageKey> = {
  permission: 'driver.problem.permission',
  'precise-off': 'driver.problem.precise-off',
  'services-off': 'driver.problem.services-off',
  failed: 'driver.problem.failed',
  clock: 'driver.problem.clock',
};

/** Problems the driver fixes in the phone's settings. */
const IN_SETTINGS: ReadonlySet<TrackingProblem> = new Set(['permission', 'precise-off', 'clock']);

export function TrackingBanner({ me, trips }: { me: DriverMe | null | undefined; trips: readonly DriverTrip[] | undefined }) {
  const { spacing } = useTheme();
  const queryClient = useQueryClient();
  const { tenantId } = useSession();
  const { record, problem, elsewhere } = useTracking();
  const [busy, setBusy] = useState(false);

  if (record?.on && record.tenantId === tenantId) {
    if (!problem) return <Banner tone="info">{t('driver.tracking.on')}</Banner>;
    return (
      <View style={{ gap: spacing.sm }}>
        <Banner tone="warning">{t(PROBLEM_TEXT[problem])}</Banner>
        {IN_SETTINGS.has(problem) ? (
          <Button title={t('driver.tracking.openSettings')} onPress={() => void Linking.openSettings()} />
        ) : null}
      </View>
    );
  }
  if (elsewhere && me && tenantId) {
    const onPress = async () => {
      setBusy(true);
      try {
        await continueHere(queryClient, tenantId, elsewhere, me.gps);
      } finally {
        setBusy(false);
      }
    };
    return (
      <View style={{ gap: spacing.sm }}>
        <Banner tone="warning">{t('driver.tracking.elsewhere')}</Banner>
        <Button title={t('driver.tracking.continueHere')} loading={busy} onPress={() => void onPress()} />
      </View>
    );
  }
  if (trips?.some((trip) => trip.status === 'in_progress')) return <Banner tone="warning">{t('driver.tracking.off')}</Banner>;
  return null;
}
