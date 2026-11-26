// The context queries, shared by the resolve gate and any screen that needs the data. Session staleTime class (15 min), the
// driver's is Daily; user-scoped keys for me/schools, tenant-prefixed for the rest.
import { useQuery } from '@tanstack/react-query';

import { STALE_TIME } from '../api/staleTime';
import { tenantKey, userKey } from '../api/queryKeys';
import { getDriverMe } from '../api/driver';
import { getMe } from '../api/identity';
import { getMyPermissions, getMySchools } from '../api/tenancy';
import { followMe } from '../features/driver/gps/controller';

export const meKey = () => userKey('me');
export const mySchoolsKey = () => userKey('my-schools');
export const myPermissionsKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'my-permissions') : userKey('my-permissions', 'no-school');

export const driverMeKey = (tenantId: string | null) =>
  tenantId ? tenantKey(tenantId, 'driver', 'me') : userKey('driver-me', 'no-school');

export const useMe = (enabled = true) =>
  useQuery({ queryKey: meKey(), queryFn: getMe, staleTime: STALE_TIME.session, enabled });

export const useMySchools = (enabled = true) =>
  useQuery({
    queryKey: mySchoolsKey(),
    queryFn: getMySchools,
    staleTime: STALE_TIME.session,
    enabled,
  });

export const useMyPermissions = (tenantId: string | null, enabled = true) =>
  useQuery({
    queryKey: myPermissionsKey(tenantId),
    queryFn: getMyPermissions,
    staleTime: STALE_TIME.session,
    enabled: enabled && tenantId !== null,
  });

/** The caller's driver profile, the school's tracking rules and the open session; null without a driver profile. */
export const useDriverMe = (tenantId: string | null, enabled = true) =>
  useQuery({
    queryKey: driverMeKey(tenantId),
    // Every answer also tells the phone what to track: at the start of the app, in the foreground and after a pull-to-refresh.
    queryFn: async () => {
      const askedAt = Date.now();
      const me = await getDriverMe();
      if (tenantId) void followMe(tenantId, me, askedAt);
      return me;
    },
    staleTime: STALE_TIME.daily,
    enabled: enabled && tenantId !== null,
  });
