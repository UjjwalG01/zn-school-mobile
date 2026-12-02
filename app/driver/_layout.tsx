// The Ionicons set only, as the other shells (the package barrel would bundle every icon font family).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, Tabs } from 'expo-router';

import { useGuard } from '../../src/auth/guards';
import { useDriverMe } from '../../src/auth/queries';
import { useSession } from '../../src/auth/session';
import { brandHeaderOptions } from '../../src/components/BrandHeader';
import { ShellSwitcher } from '../../src/components/ShellSwitcher';
import { useFollowTracking } from '../../src/features/driver/gps/useFollowTracking';
import { t } from '../../src/i18n';
import { iconSize } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/useTheme';

// Driver tabs (TRANSPORT_DRIVER_PLAN §4.2): Trips, Working hours (only while the school allows that mode) and the shared Profile.
// A trip opens as a screen without a tab.
// No bell yet: the server sends a driver no transport notifications.
export default function DriverLayout() {
  const guard = useGuard('driver');
  if (guard.kind === 'wait') return null;
  if (guard.kind === 'redirect') return <Redirect href={guard.href} />;
  return <DriverTabs />;
}

function DriverTabs() {
  const { colors, typography } = useTheme();
  useFollowTracking();
  // Read from the cache the Trips tab fills; no request of its own. An open session keeps the tab, so it can always be ended.
  const me = useDriverMe(useSession().tenantId, false).data;
  const workingHours = me?.modes.workingHours === true || me?.openSession?.mode === 'working_hours';
  return (
    <Tabs
      screenOptions={{
        ...brandHeaderOptions,
        headerRight: () => <ShellSwitcher inverse />,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: typography.caption,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('driver.trips.title'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'bus' : 'bus-outline'} color={color} size={iconSize.lg} />
          ),
        }}
      />
      <Tabs.Screen
        name="working-hours"
        options={{
          href: workingHours ? undefined : null,
          title: t('driver.hours.title'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'time' : 'time-outline'} color={color} size={iconSize.lg} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person-circle' : 'person-circle-outline'} color={color} size={iconSize.lg} />
          ),
        }}
      />
      <Tabs.Screen name="trip/[id]" options={{ href: null, title: t('driver.trip.title') }} />
    </Tabs>
  );
}
