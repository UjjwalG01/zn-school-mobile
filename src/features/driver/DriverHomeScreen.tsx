// Driver home (TRANSPORT_DRIVER_PLAN §4.3): who drives and whether they may, the tracking banner, and the trips (today's, plus a
// running one of an earlier day). A trip opens its own screen, where it is started and completed.
import { useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { View } from 'react-native';

import type { DriverTrip } from '../../api/driver';
import { useDriverMe } from '../../auth/queries';
import { useSession } from '../../auth/session';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DateConfigGate } from '../../components/DateConfigGate';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { type BadgeTone, StatusBadge } from '../../components/StatusBadge';
import { Text } from '../../components/Text';
import { type MessageKey, t } from '../../i18n';
import { formatDate } from '../../lib/date';
import { useTheme } from '../../theme/useTheme';
import { useCalendar } from '../queries';
import { finishTrip } from './actions';
import { useDriverTrips } from './queries';
import { TrackingBanner } from './TrackingBanner';

/** The route name with the way the run goes, so the driver knows whether to collect or bring the students home (ADR-0105). */
export const routeTitle = (trip: Pick<DriverTrip, 'routeName' | 'direction'>) =>
  trip.direction ? `${trip.routeName} · ${t(`driver.direction.${trip.direction}`)}` : trip.routeName;

export const TRIP_STATUS: Record<DriverTrip['status'], { label: MessageKey; tone: BadgeTone }> = {
  scheduled: { label: 'driver.status.scheduled', tone: 'neutral' },
  in_progress: { label: 'driver.status.in_progress', tone: 'success' },
  completed: { label: 'driver.status.completed', tone: 'neutral' },
  cancelled: { label: 'driver.status.cancelled', tone: 'danger' },
  aborted: { label: 'driver.status.aborted', tone: 'danger' },
};

export default function DriverHomeScreen() {
  return (
    <DateConfigGate>
      <DriverHome />
    </DateConfigGate>
  );
}

function DriverHome() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const calendar = useCalendar();
  const queryClient = useQueryClient();
  const { tenantId } = useSession();
  const me = useDriverMe(tenantId);
  const [busy, setBusy] = useState(false);
  const trips = useDriverTrips();
  // The profile was taken away: resolving again leads to another shell, or to "Use the web app".
  if (me.data === null) return <Redirect href="/resolve" />;
  const driver = me.data?.driver;
  // The running trip is completed from here too: the driver's one job when the run ends.
  const complete = async (trip: DriverTrip) => {
    if (!me.data || !tenantId) return;
    setBusy(true);
    try {
      await finishTrip(queryClient, tenantId, trip, me.data.gps);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      refreshing={me.isRefetching || trips.isRefetching}
      onRefresh={() => {
        void me.refetch();
        void trips.refetch();
      }}
    >
      <QueryState query={me}>
        {driver?.ineligibleReason ? (
          <Banner tone="warning">{t('driver.ineligible', { reason: driver.ineligibleReason })}</Banner>
        ) : null}
        <TrackingBanner me={me.data} trips={trips.data} />
        <Card chevron={false}>
          <Text variant="title">{driver?.fullName}</Text>
          <Text tone="muted">{driver?.staffCode}</Text>
        </Card>
      </QueryState>
      <QueryState query={trips} isEmpty={trips.data?.length === 0} emptyText={t('driver.trips.empty')}>
        {/* A running trip first: it is the one the driver comes back for. */}
        {[...(trips.data ?? [])]
          .sort((a, b) => Number(b.status === 'in_progress') - Number(a.status === 'in_progress'))
          .map((trip) => {
            const status = TRIP_STATUS[trip.status];
            const running = trip.status === 'in_progress';
            return (
              <Fragment key={trip.id}>
                <Card
                  tint={running ? colors.success : undefined}
                  onPress={() => router.push({ pathname: '/driver/trip/[id]', params: { id: trip.id } })}
                  accessibilityLabel={`${routeTitle(trip)}, ${trip.departureTime}, ${t(status.label)}`}
                >
                  <View style={{ gap: spacing.xs }}>
                    {running ? <Text variant="title">{t('driver.trips.runningNow')}</Text> : null}
                    <Text variant="bodyLarge">{routeTitle(trip)}</Text>
                    <Text tone="muted">
                      {t('driver.trip.times', { from: trip.departureTime, to: trip.endTime })} · {trip.vehicleName}
                    </Text>
                    {me.data && trip.serviceDate !== me.data.today ? (
                      <Text tone="muted">{t('driver.trips.earlier', { date: formatDate(trip.serviceDate, calendar) })}</Text>
                    ) : null}
                    {running ? null : <StatusBadge label={t(status.label)} tone={status.tone} />}
                  </View>
                </Card>
                {running && me.data ? (
                  <Button size="large" title={t('driver.trip.complete')} loading={busy} onPress={() => void complete(trip)} />
                ) : null}
              </Fragment>
            );
          })}
      </QueryState>
    </Screen>
  );
}
