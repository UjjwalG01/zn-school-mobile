// One trip (TRANSPORT_DRIVER_PLAN §4.3): its stops with planned and reached times, Start and Complete (both confirm), and while this
// phone sends its position: last fix, last upload, points waiting and lost. Read from the trips list: no request of its own.
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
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
import { StatusBadge } from '../../components/StatusBadge';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { formatTimestamp } from '../../lib/date';
import { useTheme } from '../../theme/useTheme';
import { useCalendar, useTenantSettings } from '../queries';
import { beginTrip, finishTrip } from './actions';
import { routeTitle, TRIP_STATUS } from './DriverHomeScreen';
import { useTracking } from './gps/record';
import { useDriverTrips } from './queries';
import { TrackingBanner } from './TrackingBanner';

export default function TripScreen() {
  return (
    <DateConfigGate>
      <Trip />
    </DateConfigGate>
  );
}

function Trip() {
  const { spacing } = useTheme();
  const calendar = useCalendar();
  const zone = useTenantSettings().data?.timezone;
  const queryClient = useQueryClient();
  const { tenantId } = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useDriverMe(tenantId);
  const trips = useDriverTrips();
  const tracking = useTracking();
  const [busy, setBusy] = useState(false);
  // "Can be started from" only while that time is ahead; taken when the screen opens (a pull-to-refresh keeps it).
  const [openedAt] = useState(Date.now);
  const trip = trips.data?.find((candidate) => candidate.id === id);
  const at = (ms: number | null) => (ms === null ? t('driver.trip.never') : formatTimestamp(ms, calendar, zone));

  const act = async (job: typeof beginTrip) => {
    if (!trip || !me.data || !tenantId) return;
    setBusy(true);
    try {
      await job(queryClient, tenantId, trip, me.data.gps);
    } finally {
      setBusy(false);
    }
  };
  const sendingHere = tracking.record?.on === true && trip !== undefined && tracking.record.tripId === trip.id;

  return (
    <Screen refreshing={trips.isRefetching} onRefresh={() => void trips.refetch()}>
      <QueryState query={trips} isEmpty={!trip} emptyText={t('driver.trip.gone')}>
        {trip ? (
          <>
            {me.data?.driver.ineligibleReason ? (
              <Banner tone="warning">{t('driver.ineligible', { reason: me.data.driver.ineligibleReason })}</Banner>
            ) : null}
            <TrackingBanner me={me.data} trips={trips.data} />
            <Card chevron={false}>
              <View style={{ gap: spacing.xs }}>
                <Text variant="title">{routeTitle(trip)}</Text>
                <Text tone="muted">
                  {trip.routeCode} · {t('driver.trip.vehicle', { name: trip.vehicleName, registration: trip.vehicleRegistrationNo })}
                </Text>
                <Text>{t('driver.trip.times', { from: trip.departureTime, to: trip.endTime })}</Text>
                <StatusBadge label={t(TRIP_STATUS[trip.status].label)} tone={TRIP_STATUS[trip.status].tone} />
                {trip.cancelReason ? <Text tone="muted">{trip.cancelReason}</Text> : null}
                {trip.notes ? <Text>{trip.notes}</Text> : null}
              </View>
            </Card>

            {trip.status === 'scheduled' && me.data ? (
              <>
                {openedAt < Date.parse(trip.startAllowedFrom) ? (
                  <Text tone="muted">{t('driver.trip.startFrom', { time: at(Date.parse(trip.startAllowedFrom)) })}</Text>
                ) : null}
                <Button
                  size="large"
                  title={t('driver.trip.start')}
                  loading={busy}
                  disabled={me.data.driver.ineligibleReason !== null}
                  onPress={() => void act(beginTrip)}
                />
              </>
            ) : null}
            {trip.status === 'in_progress' && me.data ? (
              <Button size="large" title={t('driver.trip.complete')} loading={busy} onPress={() => void act(finishTrip)} />
            ) : null}

            {sendingHere ? (
              <Card chevron={false}>
                <View style={{ gap: spacing.xs }}>
                  <Text>{t('driver.trip.lastFix', { time: at(tracking.lastFixAt) })}</Text>
                  <Text>{t('driver.trip.lastUpload', { time: at(tracking.lastUploadAt) })}</Text>
                  <Text>{t('driver.trip.waiting', { count: tracking.waiting })}</Text>
                  {tracking.dropped > 0 ? <Text tone="error">{t('driver.trip.dropped', { count: tracking.dropped })}</Text> : null}
                </View>
              </Card>
            ) : null}

            <Text variant="title">{t('driver.trip.stops')}</Text>
            {trip.stops.map((stop) => (
              <Card key={stop.stopId} chevron={false}>
                <View style={{ gap: spacing.xs }}>
                  <Text variant="bodyLarge">
                    {stop.sequence}. {stop.name}
                  </Text>
                  <Text tone="muted">
                    {t('driver.trip.planned', { time: at(Date.parse(trip.plannedStart) + stop.plannedOffsetMinutes * 60_000) })}
                  </Text>
                  {stop.arrivedAt ? <Text>{t('driver.trip.arrived', { time: at(Date.parse(stop.arrivedAt)) })}</Text> : null}
                </View>
              </Card>
            ))}
          </>
        ) : null}
      </QueryState>
    </Screen>
  );
}
