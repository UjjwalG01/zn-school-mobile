// The bus card on a child's profile (TRANSPORT_GUARDIAN_PLAN §6c): route and stop, today's trips with their status, and the way to the
// map. Hidden unless the school has transport and the login may read it, and hidden when the child has no assignment and no trip today.
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { StatusBadge } from '../../../components/StatusBadge';
import { Text } from '../../../components/Text';
import { t } from '../../../i18n';
import { formatTimestamp } from '../../../lib/date';
import { useTheme } from '../../../theme/useTheme';
import { routeTitle, TRIP_STATUS } from '../../transport/tripLabels';
import { useCalendar, useTenantSettings } from '../../queries';
import type { FeatureAccess } from '../../visibility';
import { isFeatureVisible } from '../../visibility';
import { useVisibilityContext } from '../../useVisibleFeatures';
import { guardianBusHref } from '../routes';
import { useChildBus } from './queries';

export const GUARDIAN_TRANSPORT_ACCESS: FeatureAccess = {
  audience: 'guardian',
  requiredPermission: 'portal.transport.read',
  requiredEntitlement: 'transport',
  mobileModuleKey: null,
};

export function BusCard({ studentId }: { studentId: string }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const calendar = useCalendar();
  const schoolZone = useTenantSettings().data?.timezone;
  const ctx = useVisibilityContext('guardian');
  const visible = ctx !== null && isFeatureVisible(GUARDIAN_TRANSPORT_ACCESS, ctx);
  const bus = useChildBus(studentId, visible).data;
  if (!visible || !bus || (!bus.assignment && bus.trips.length === 0)) return null;
  const { assignment } = bus;
  const at = (iso: string) => formatTimestamp(Date.parse(iso), calendar, schoolZone);

  return (
    <Card chevron={false}>
      <View style={{ gap: spacing.xs }}>
        <Text variant="title">{t('guardian.bus.title')}</Text>
        {assignment?.pickupRouteName ? (
          <Text>{t('guardian.bus.pickup', { route: assignment.pickupRouteName, stop: assignment.pickupStopName ?? '' })}</Text>
        ) : null}
        {assignment?.dropRouteName ? (
          <Text>{t('guardian.bus.drop', { route: assignment.dropRouteName, stop: assignment.dropStopName ?? '' })}</Text>
        ) : null}
        {bus.trips.length === 0 ? <Text tone="muted">{t('guardian.bus.noTrips')}</Text> : null}
        {bus.trips.map((trip) => (
          <View key={trip.id} style={{ gap: spacing.xs }}>
            <Text>{`${routeTitle(trip)} · ${at(trip.actualStart ?? trip.plannedStart)}`}</Text>
            <StatusBadge label={t(TRIP_STATUS[trip.status].label)} tone={TRIP_STATUS[trip.status].tone} />
          </View>
        ))}
        <Button title={t('guardian.bus.open')} variant="link" onPress={() => router.push(guardianBusHref(studentId))} />
      </View>
    </Card>
  );
}
