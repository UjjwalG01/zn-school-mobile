import type { ReactNode } from 'react';
import { ActivityIndicator } from 'react-native';

import { useSchoolTodayQuery, useTenantSettings } from '../features/queries';
import { t } from '../i18n';
import { useTheme } from '../theme/useTheme';
import { Button } from './Button';
import { MessageScreen } from './MessageScreen';
import { queryView } from './QueryState';

/**
 * Blocks a date-bearing screen until the tenant's calendar and the school's today are known: neither is ever assumed (no phone
 * date). Cached settings (kept on disk) pass straight through; today is asked once per app start, then kept fresh in memory.
 * Children read them with `useCalendar()` and `useSchoolToday()`. `needsToday={false}` waits for the calendar only (a whole shell
 * whose screens never read the school's today: an offline cold start still opens on cached data).
 */
export function DateConfigGate({ children, needsToday = true }: { children: ReactNode; needsToday?: boolean }) {
  const settings = useTenantSettings();
  const today = useSchoolTodayQuery();
  const { colors } = useTheme();
  // The first query that is not ready decides what shows.
  const pending = queryView(settings) !== 'content' || !needsToday ? settings : today;
  const view = queryView(pending);

  if (view === 'content') return <>{children}</>;
  if (view === 'hidden') return null; // the session layer is already handling this error
  if (view === 'loading') {
    return (
      <MessageScreen title={t('common.loading')}>
        <ActivityIndicator color={colors.accent} accessibilityLabel={t('common.loading')} />
      </MessageScreen>
    );
  }
  return (
    <MessageScreen title={t('common.loadFailed')} body={view === 'offline' ? t('common.offline') : undefined}>
      <Button title={t('common.retry')} onPress={() => void pending.refetch()} />
    </MessageScreen>
  );
}
