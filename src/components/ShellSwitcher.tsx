import { setShells, useSession } from '../auth/session';
import type { Shell } from '../auth/tenantStore';
import { type MessageKey, t } from '../i18n';
import { Button } from './Button';

export const shellLabelKey = (shell: Shell): MessageKey => `shell.${shell}`;

/**
 * Header action for users who hold several shells (ARCHITECTURE §3): opens the next one in order, so each of three is in reach.
 * Renders nothing otherwise. `inverse` on the brand header.
 */
export function ShellSwitcher({ inverse }: { inverse?: boolean }) {
  const { shell, shells } = useSession();
  if (!shell) return null;
  const other = shells[(shells.indexOf(shell) + 1) % shells.length];
  if (!other || other === shell) return null;
  // The shell layouts' guards re-route once the store changes.
  return (
    <Button
      variant="link"
      inverse={inverse}
      title={t('shell.switchTo', { shell: t(shellLabelKey(other)) })}
      onPress={() => setShells(shells, other)}
    />
  );
}
