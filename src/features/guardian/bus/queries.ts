// Guardian bus reads. The summary is Daily class; the live read polls every 10 s only while the bus screen is focused and the app is
// in the foreground (ADR-0099 D6), and never reaches the disk (a child's bus position is not kept after the app closes).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { tenantKey } from '../../../api/queryKeys';
import { STALE_TIME } from '../../../api/staleTime';
import { getChildBus, getChildBusLive } from '../../../api/transport';
import { useSession } from '../../../auth/session';

export const BUS_POLL_MS = 10_000;

export function useChildBus(studentId: string | null, enabled = true) {
  const { tenantId } = useSession();
  return useQuery({
    queryKey: tenantKey(tenantId ?? 'none', 'guardian', studentId ?? 'none', 'bus'),
    queryFn: () => getChildBus(studentId!),
    staleTime: STALE_TIME.daily,
    enabled: enabled && tenantId !== null && studentId !== null,
  });
}

/** True while the app is in the foreground (a cold-start 'unknown' state counts as foreground). */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => setActive(status === 'active'));
    return () => subscription.remove();
  }, []);
  return active;
}

/**
 * The child's running trip and bus position. `refetchIntervalInBackground` because the app's focusManager skips a return to the
 * foreground within 60 s (queryClient.ts); this hook's own AppState check stops the poll instead.
 */
export function useChildBusLive(studentId: string | null) {
  const { tenantId } = useSession();
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const active = useAppActive();
  const polling = focused && active;
  const live = useQuery({
    queryKey: tenantKey(tenantId ?? 'none', 'guardian', studentId ?? 'none', 'bus', 'live'),
    queryFn: () => getChildBusLive(studentId!),
    staleTime: 0,
    refetchInterval: BUS_POLL_MS,
    refetchIntervalInBackground: true,
    meta: { persist: false },
    enabled: polling && tenantId !== null && studentId !== null,
  });
  // The card's trip list is Daily class: when the running trip starts, changes status or ends, it is read again, so the card
  // never says Scheduled while this screen shows the bus moving (fix E). Location polling stays on this screen only.
  const tripKey = live.data ? `${live.data.trip?.id ?? ''}:${live.data.trip?.status ?? ''}` : null;
  useEffect(() => {
    if (tripKey === null) return;
    void queryClient.invalidateQueries({
      queryKey: tenantKey(tenantId ?? 'none', 'guardian', studentId ?? 'none', 'bus'),
      exact: true,
    });
  }, [tripKey, queryClient, tenantId, studentId]);
  return live;
}
