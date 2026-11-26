// The Ionicons set only, as the other shells (the package barrel would bundle every icon font family).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, Tabs } from 'expo-router';

import { useGuard } from '../../src/auth/guards';
import { brandHeaderOptions } from '../../src/components/BrandHeader';
import { ShellSwitcher } from '../../src/components/ShellSwitcher';
import { useFollowTracking } from '../../src/features/driver/gps/useFollowTracking';
import { t } from '../../src/i18n';
import { iconSize } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/useTheme';

// Driver tabs (Transport Phase 5.1): Trips and the shared Profile. Working hours and the trip screens come with Phase 5.4.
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
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person-circle' : 'person-circle-outline'} color={color} size={iconSize.lg} />
          ),
        }}
      />
    </Tabs>
  );
}
