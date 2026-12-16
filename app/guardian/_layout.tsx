import { Redirect, Stack } from 'expo-router';

import { useGuard } from '../../src/auth/guards';
import { shellHeaderOptions } from '../../src/components/BrandHeader';
import { DateConfigGate } from '../../src/components/DateConfigGate';
import { GuardianChildProvider } from '../../src/features/guardian/GuardianChildContext';
import { GUARDIAN_INBOX_HREF } from '../../src/features/guardian/routes';
import { NotificationBell } from '../../src/features/notifications/NotificationBell';
import { t } from '../../src/i18n';

// The guardian shell: a stack whose first screen is the tab bar ((tabs)/_layout.tsx). Detail screens are pushed above it,
// so they get a back arrow, the iOS swipe back and a fresh screen per child or result. The child a screen shows is held by
// GuardianChildProvider, so every child-scoped tab and the child profile share one selection.
export default function GuardianLayout() {
  const guard = useGuard('guardian');
  if (guard.kind === 'wait') return null;
  if (guard.kind === 'redirect') return <Redirect href={guard.href} />;
  // Every guardian screen shows dates: none draws until the school's calendar is known (never assumed AD), so they read useCalendar().
  return (
    <DateConfigGate needsToday={false}>
    <GuardianChildProvider>
      <Stack screenOptions={shellHeaderOptions(<NotificationBell href={GUARDIAN_INBOX_HREF} />)}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="students/[studentId]" options={{ title: t('guardian.student.title') }} />
        <Stack.Screen name="results/[resultId]" options={{ title: t('guardian.results.detailTitle') }} />
        <Stack.Screen name="bus/[studentId]" options={{ title: t('guardian.bus.title') }} />
        <Stack.Screen name="inbox" options={{ title: t('notifications.title') }} />
        <Stack.Screen name="notices" options={{ title: t('guardian.notices.title') }} />
        <Stack.Screen name="calendar" options={{ title: t('guardian.calendar.title') }} />
      </Stack>
    </GuardianChildProvider>
    </DateConfigGate>
  );
}
