// The child's bus on a map (TRANSPORT_GUARDIAN_PLAN §6c, G6-1): a WebView with the bundled Leaflet page, fed by `/live` every 10 s while
// this screen is focused and the app is in the foreground. Below the map, the trip's stops in driving order (ADR-0105).
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Banner } from '../../../components/Banner';
import { Card } from '../../../components/Card';
import { QueryState } from '../../../components/QueryState';
import { Screen } from '../../../components/Screen';
import { Text } from '../../../components/Text';
import { t, type MessageKey } from '../../../i18n';
import { formatTimestamp } from '../../../lib/date';
import { env } from '../../../lib/env';
import { useTheme } from '../../../theme/useTheme';
import { routeTitle } from '../../transport/tripLabels';
import { useCalendar, useTenantSettings } from '../../queries';
import { busState, childStopId, mapPayload, type BusState } from './busModel';
import { mapHtml } from './mapHtml';
import { useChildBus, useChildBusLive } from './queries';

const STATE_TEXT: Record<Exclude<BusState, 'none'>, { text: MessageKey; tone: 'info' | 'warning' | 'success' }> = {
  waiting: { text: 'guardian.bus.waiting', tone: 'info' },
  live: { text: 'guardian.bus.live', tone: 'success' },
  stale: { text: 'guardian.bus.stale', tone: 'warning' },
  offline: { text: 'guardian.bus.offline', tone: 'warning' },
};

const MAP_HEIGHT = 360;

export default function BusScreen() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const { colors, spacing } = useTheme();
  const calendar = useCalendar();
  const schoolZone = useTenantSettings().data?.timezone;
  const live = useChildBusLive(studentId ?? null);
  const assignment = useChildBus(studentId ?? null).data?.assignment ?? null;
  const web = useRef<WebView>(null);
  const html = useMemo(
    () => mapHtml({ accent: colors.accent, muted: colors.textMuted, destructive: colors.destructive }),
    [colors.accent, colors.textMuted, colors.destructive],
  );
  const state = busState(live.data);
  const payload = mapPayload(live.data, assignment);
  const script = payload ? `window.update(${JSON.stringify(payload)});true;` : null;
  // Each poll redraws the map; onLoadEnd covers the first payload arriving before the page is ready.
  useEffect(() => {
    if (script) web.current?.injectJavaScript(script);
  }, [script]);
  const trip = live.data?.trip ?? null;
  const mine = trip ? childStopId(assignment, trip) : null;
  const at = (iso: string) => formatTimestamp(Date.parse(iso), calendar, schoolZone);

  return (
    <Screen refreshing={live.isRefetching} onRefresh={() => void live.refetch()}>
      <QueryState query={live}>
        {state === 'none' || !trip ? (
          <Text tone="muted">{t('guardian.bus.none')}</Text>
        ) : (
          <View style={{ gap: spacing.md }}>
            <Banner tone={STATE_TEXT[state].tone}>
              {t(STATE_TEXT[state].text, {
                time: live.data?.position ? at(live.data.position.capturedAt) : '',
              })}
            </Banner>
            <Text variant="title">{routeTitle(trip)}</Text>
            <Text tone="muted">{t('guardian.bus.vehicle', { name: trip.vehicleName, registration: trip.vehicleRegistrationNo })}</Text>
            <View style={{ height: MAP_HEIGHT, borderRadius: spacing.sm, overflow: 'hidden' }}>
              <WebView
                ref={web}
                source={{ html, baseUrl: env.apiUrl }}
                originWhitelist={['*']}
                onLoadEnd={() => script && web.current?.injectJavaScript(script)}
                setSupportMultipleWindows={false}
                nestedScrollEnabled
                accessibilityLabel={t('guardian.bus.mapLabel')}
              />
            </View>
            {trip.stops.map((stop) => (
              <Card key={stop.stopId} chevron={false} tint={stop.stopId === mine ? colors.accent : undefined}>
                <Text>{stop.stopId === mine ? t('guardian.bus.yourStop', { name: stop.name }) : stop.name}</Text>
                <Text tone="muted">
                  {stop.arrivedAt ? t('guardian.bus.reached', { time: at(stop.arrivedAt) }) : t('guardian.bus.notReached')}
                </Text>
              </Card>
            ))}
          </View>
        )}
      </QueryState>
    </Screen>
  );
}
