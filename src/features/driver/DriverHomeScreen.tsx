// Driver home (Transport Phase 5.1): who drives, and whether they may. The trips, Start and tracking come with Phase 5.4
// (docs/project/TRANSPORT_DRIVER_PLAN.md).
import { Redirect } from 'expo-router';

import { useDriverMe } from '../../auth/queries';
import { useSession } from '../../auth/session';
import { Banner } from '../../components/Banner';
import { Card } from '../../components/Card';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';

export default function DriverHomeScreen() {
  const query = useDriverMe(useSession().tenantId);
  // The profile was taken away: resolving again leads to another shell, or to "Use the web app".
  if (query.data === null) return <Redirect href="/resolve" />;
  const driver = query.data?.driver;

  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryState query={query}>
        {driver?.ineligibleReason ? (
          <Banner tone="warning">{t('driver.ineligible', { reason: driver.ineligibleReason })}</Banner>
        ) : null}
        <Card>
          <Text variant="title">{driver?.fullName}</Text>
          <Text tone="muted">{driver?.staffCode}</Text>
        </Card>
        <Text tone="muted">{t('shell.placeholder')}</Text>
      </QueryState>
    </Screen>
  );
}
