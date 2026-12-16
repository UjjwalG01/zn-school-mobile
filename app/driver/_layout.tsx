import { Redirect, Stack } from 'expo-router';

import { useGuard } from '../../src/auth/guards';
import { brandHeaderOptions } from '../../src/components/BrandHeader';
import { useFollowTracking } from '../../src/features/driver/gps/useFollowTracking';
import { t } from '../../src/i18n';

// The driver shell: a stack whose first screen is the tab bar ((tabs)/_layout.tsx). A trip is pushed above it, so it gets
// a back arrow and the iOS swipe back.
// No bell yet: the server sends a driver no transport notifications.
export default function DriverLayout() {
  const guard = useGuard('driver');
  if (guard.kind === 'wait') return null;
  if (guard.kind === 'redirect') return <Redirect href={guard.href} />;
  return <DriverStack />;
}

function DriverStack() {
  useFollowTracking();
  return (
    <Stack screenOptions={brandHeaderOptions}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="trip/[id]" options={{ title: t('driver.trip.title') }} />
    </Stack>
  );
}
