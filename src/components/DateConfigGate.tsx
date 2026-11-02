import type { ReactNode } from 'react';
import { ActivityIndicator } from 'react-native';

import { useTenantSettings } from '../features/queries';
import { t } from '../i18n';
import { useTheme } from '../theme/useTheme';
import { Button } from './Button';
import { MessageScreen } from './MessageScreen';
import { queryView } from './QueryState';

/**
 * Blocks a date-bearing screen until the tenant's calendar is known: no calendar is ever assumed.
 * Cached settings (kept on disk) pass straight through, so this only shows on a first load or a first
 * load that failed. Children read the calendar with `useCalendar()`.
 */
export function DateConfigGate({ children }: { children: ReactNode }) {
  const settings = useTenantSettings();
  const { colors } = useTheme();
  const view = queryView(settings);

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
      <Button title={t('common.retry')} onPress={() => void settings.refetch()} />
    </MessageScreen>
  );
}
