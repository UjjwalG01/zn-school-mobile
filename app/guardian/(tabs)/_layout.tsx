// The Ionicons set only, as the teacher shell (the package barrel would bundle every icon font family).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';

import { shellHeaderOptions } from '../../../src/components/BrandHeader';
import { ShellSwitcher } from '../../../src/components/ShellSwitcher';
import { GUARDIAN_INBOX_HREF } from '../../../src/features/guardian/routes';
import { NotificationBell } from '../../../src/features/notifications/NotificationBell';
import { t } from '../../../src/i18n';
import { iconSize } from '../../../src/theme/tokens';
import { useTheme } from '../../../src/theme/useTheme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Guardian tabs (GV-D9): Home, Attendance, Results, Fees, Profile. The detail screens (child profile, result, bus, inbox,
// notices, calendar) are screens of the parent stack, so they open above the tab bar with a back arrow and the iOS swipe back.
export default function GuardianTabsLayout() {
  const { colors, typography } = useTheme();
  return (
    <Tabs
      screenOptions={{
        ...shellHeaderOptions(<NotificationBell href={GUARDIAN_INBOX_HREF} />),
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
          title: t('shell.home'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={(focused ? 'home' : 'home-outline') as IconName} color={color} size={iconSize.lg} />
          ),
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: t('tabs.attendance'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={(focused ? 'checkmark-circle' : 'checkmark-circle-outline') as IconName}
              color={color}
              size={iconSize.lg}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="results"
        options={{
          title: t('guardian.results.title'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={(focused ? 'ribbon' : 'ribbon-outline') as IconName} color={color} size={iconSize.lg} />
          ),
        }}
      />
      <Tabs.Screen
        name="fees"
        options={{
          title: t('guardian.fees.title'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={(focused ? 'wallet' : 'wallet-outline') as IconName} color={color} size={iconSize.lg} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={(focused ? 'person-circle' : 'person-circle-outline') as IconName}
              color={color}
              size={iconSize.lg}
            />
          ),
        }}
      />
    </Tabs>
  );
}
