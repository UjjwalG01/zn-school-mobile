// Driver home (Transport Phase 5.1): who drives, and whether they may. The trips, Start and tracking come with Phase 5.4
// (docs/project/TRANSPORT_DRIVER_PLAN.md). A holder of the permission without a driver profile (a school administrator) is told so.
import { ApiError, NOT_A_DRIVER_CODE } from '../../api/errors';
import { Banner } from '../../components/Banner';
import { Card } from '../../components/Card';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { t } from '../../i18n';
import { useRefreshSchoolsOnFeatureDenied } from '../featureDenied';
import { useDriverMe } from './queries';

export default function DriverHomeScreen() {
  const query = useDriverMe();
  useRefreshSchoolsOnFeatureDenied(query.error);
  const driver = query.data?.driver;
  // Checked before the cached profile: it may have been taken away since.
  const notADriver = query.error instanceof ApiError && query.error.errorCode === NOT_A_DRIVER_CODE;

  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      {notADriver ? (
        <Card>
          <Text variant="title" accessibilityRole="header">
            {t('driver.notADriver.title')}
          </Text>
          <Text tone="muted">{t('driver.notADriver.body')}</Text>
        </Card>
      ) : (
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
      )}
    </Screen>
  );
}
