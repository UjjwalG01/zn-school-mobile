// Working hours (TRANSPORT_DRIVER_PLAN §4.3): pick one of today's vehicles and start, or see the open session and end it. The tab
// shows only while the school allows this mode.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { useDriverMe } from '../../auth/queries';
import { useSession } from '../../auth/session';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DateConfigGate } from '../../components/DateConfigGate';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { SelectField } from '../../components/SelectField';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { formatTimestamp } from '../../lib/date';
import { useTheme } from '../../theme/useTheme';
import { useCalendar, useTenantSettings } from '../queries';
import { beginWorkingHours, finishWorkingHours } from './actions';
import { TrackingBanner } from './TrackingBanner';

export default function WorkingHoursScreen() {
  return (
    <DateConfigGate>
      <WorkingHours />
    </DateConfigGate>
  );
}

function WorkingHours() {
  const { spacing } = useTheme();
  const calendar = useCalendar();
  const zone = useTenantSettings().data?.timezone;
  const queryClient = useQueryClient();
  const { tenantId } = useSession();
  const me = useDriverMe(tenantId);
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const data = me.data;
  const open = data?.openSession?.mode === 'working_hours' ? data.openSession : null;
  const run = async (job: () => Promise<boolean>) => {
    setBusy(true);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen refreshing={me.isRefetching} onRefresh={() => void me.refetch()}>
      <QueryState query={me}>
        {data && tenantId ? (
          <>
            {data.driver.ineligibleReason ? (
              <Banner tone="warning">{t('driver.ineligible', { reason: data.driver.ineligibleReason })}</Banner>
            ) : null}
            <TrackingBanner me={data} trips={undefined} />
            {open ? (
              <>
                <Card chevron={false}>
                  <View style={{ gap: spacing.xs }}>
                    <Text variant="bodyLarge">
                      {data.vehicles.find((vehicle) => vehicle.id === open.vehicleId)?.name ?? t('driver.hours.vehicle')}
                    </Text>
                    <Text tone="muted">{t('driver.hours.until', { time: formatTimestamp(Date.parse(open.expiresAt), calendar, zone) })}</Text>
                  </View>
                </Card>
                <Button
                  size="large"
                  title={t('driver.hours.end')}
                  loading={busy}
                  onPress={() => void run(() => finishWorkingHours(queryClient, tenantId, open.id))}
                />
              </>
            ) : data.vehicles.length === 0 ? (
              <Text tone="muted">{t('driver.hours.noVehicle')}</Text>
            ) : (
              <>
                <SelectField
                  label={t('driver.hours.vehicle')}
                  value={vehicleId}
                  options={data.vehicles.map((vehicle) => ({ value: vehicle.id, label: vehicle.name, hint: vehicle.registrationNo }))}
                  onChange={setVehicleId}
                />
                <Text tone="muted">{t('driver.hours.limit', { hours: Number((data.workingHoursMaxMinutes / 60).toFixed(1)) })}</Text>
                <Button
                  size="large"
                  title={t('driver.hours.start')}
                  loading={busy}
                  disabled={vehicleId === null || data.driver.ineligibleReason !== null || data.openSession !== null}
                  onPress={() => void run(() => beginWorkingHours(queryClient, tenantId, vehicleId!, data.gps))}
                />
              </>
            )}
          </>
        ) : null}
      </QueryState>
    </Screen>
  );
}
