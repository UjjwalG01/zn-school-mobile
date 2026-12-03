// Logout (security.md §4, AUTH_AND_SESSION §6): revoke best-effort, then ALWAYS wipe locally —
// it works offline. Used by "Sign out" and by the `unauthorized` event.
import type { QueryClient } from '@tanstack/react-query';

import { logoutRequest } from '../api/identity';
import { leaveTracking } from '../features/driver/gps/controller';
import { unregisterPush } from '../features/push/push';
import { clearCachedFiles } from '../lib/files';
import { resetPersistedCache } from '../lib/queryClient';
import { endSession, type SessionNotice } from './session';
import { clearContext } from './tenantStore';
import { clearTokens, loadRefreshToken } from './tokenStore';

export interface LogoutOptions {
  /** Skip `POST /identity/logout` (the session is already dead, e.g. refresh was rejected). */
  remote?: boolean;
  notice?: SessionNotice;
}

export async function logout(
  queryClient: QueryClient,
  { remote = true, notice }: LogoutOptions = {},
): Promise<void> {
  // Capture the refresh token first; the revoke call must not delay (or block) the local wipe.
  const refreshToken = remote ? await loadRefreshToken().catch(() => null) : null;

  // Leave the signed-in screens first so nothing refetches into the cache we are about to clear.
  endSession(notice ?? null);
  await queryClient.cancelQueries();

  // This phone stops getting the person's pushes; it needs the access token, so it goes before the revoke and the wipe
  // (at most 3 s). A dead session cannot ask: the token stays until the next person signs in here and takes it over.
  if (remote) await unregisterPush();
  if (refreshToken) void logoutRequest(refreshToken).catch(() => undefined);

  // Every step runs even if another fails.
  await Promise.allSettled([
    clearTokens(),
    clearContext(),
    resetPersistedCache(queryClient),
    leaveTracking(remote),
    Promise.resolve().then(clearCachedFiles),
  ]);
}
