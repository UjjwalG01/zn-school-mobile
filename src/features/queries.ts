// Tenant-level reads shared by the feature shell: calendar preference and mobile-module toggles.
// Same null-tenant pattern as `myPermissionsKey` in src/auth/queries.ts.
import { useQuery } from '@tanstack/react-query';

import { getMobileModules, getSchoolToday, getTenantSettings } from '../api/settings';
import { tenantKey, userKey } from '../api/queryKeys';
import { STALE_TIME } from '../api/staleTime';
import { useSession } from '../auth/session';
import type { CalendarPreference } from '../lib/date';

export const tenantSettingsKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'tenant-settings') : userKey('tenant-settings', 'no-school');
export const mobileModulesKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'mobile-modules') : userKey('mobile-modules', 'no-school');
export const schoolTodayKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'school-today') : userKey('school-today', 'no-school');

/**
 * `GET /settings/tenant/today` — Daily class: refetched at once on a cold start (older than 5 minutes) and when the app comes back.
 * Kept on disk so an offline start still has the school's last known date rather than none; a screen that keeps a date in state
 * derives it from this value, so the fresh answer replaces yesterday's.
 */
export function useSchoolTodayQuery() {
  const { tenantId } = useSession();
  return useQuery({
    queryKey: schoolTodayKey(tenantId),
    queryFn: getSchoolToday,
    staleTime: STALE_TIME.daily,
    enabled: tenantId !== null,
  });
}

/** The school's today (`YYYY-MM-DD`), never the phone's: call it only under `DateConfigGate`, which waits for it. */
export function useSchoolToday(): string {
  const today = useSchoolTodayQuery().data;
  if (!today) throw new Error('useSchoolToday must be used under DateConfigGate');
  return today;
}

/** `GET /settings/tenant` — Reference class (changes rarely). */
export function useTenantSettings() {
  const { tenantId } = useSession();
  return useQuery({
    queryKey: tenantSettingsKey(tenantId),
    queryFn: getTenantSettings,
    staleTime: STALE_TIME.reference,
    enabled: tenantId !== null,
  });
}

/**
 * The tenant's calendar, never assumed: call it only under `DateConfigGate`, which renders its
 * children only once the setting is loaded. Throws outside the gate rather than guess a calendar.
 */
export function useCalendar(): CalendarPreference {
  const calendar = useTenantSettings().data?.calendarPreference;
  if (!calendar) throw new Error('useCalendar must be used under DateConfigGate');
  return calendar;
}

/** `GET /settings/tenant/mobile-modules` — Session class, like the other visibility inputs. */
export function useMobileModules() {
  const { tenantId } = useSession();
  return useQuery({
    queryKey: mobileModulesKey(tenantId),
    queryFn: getMobileModules,
    staleTime: STALE_TIME.session,
    enabled: tenantId !== null,
  });
}
