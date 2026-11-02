// Tenant-level reads shared by the feature shell: calendar preference and mobile-module toggles.
// Same null-tenant pattern as `myPermissionsKey` in src/auth/queries.ts.
import { useQuery } from '@tanstack/react-query';

import { getMobileModules, getTenantSettings } from '../api/settings';
import { tenantKey, userKey } from '../api/queryKeys';
import { STALE_TIME } from '../api/staleTime';
import { useSession } from '../auth/session';
import type { CalendarPreference } from '../lib/date';

export const tenantSettingsKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'tenant-settings') : userKey('tenant-settings', 'no-school');
export const mobileModulesKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'mobile-modules') : userKey('mobile-modules', 'no-school');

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
