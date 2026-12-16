import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useMySchools } from '../../auth/queries';
import { chooseSchool } from '../../auth/schoolActions';
import { setShells, useSession } from '../../auth/session';
import { registerPush } from './push';
import { type PushData, pushHref, pushShell, readPushData } from './pushModel';

/**
 * Registers the phone for push on every signed-in start, and opens the screen a tapped push points at (G6-4). A push of
 * another of the person's schools first switches to it (`tenantId` in the push); navigation waits until the shell is shown,
 * so the resolve screen's own redirect never overrides it. Renders nothing.
 */
export function PushHandler() {
  const session = useSession();
  const signedIn = session.status === 'signed-in';
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const schools = useMySchools(signedIn);
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  const pending = useRef<PushData | null>(null);

  useEffect(() => {
    if (signedIn) void registerPush().catch(() => undefined);
  }, [signedIn]);

  useEffect(() => {
    if (response && response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
      const id = response.notification.request.identifier;
      if (handled.current !== id) {
        handled.current = id;
        pending.current = readPushData(response.notification.request.content.data);
      }
    }
    const push = pending.current;
    if (!push) return;
    // A tap that led to the login screen is not carried over to whoever signs in.
    if (session.status === 'signed-out') {
      pending.current = null;
      return;
    }
    if (!signedIn) return;
    let target = push;
    if (push.tenantId && push.tenantId !== session.tenantId) {
      if (!schools.data) return;
      if (schools.data.some((school) => school.tenantId === push.tenantId)) {
        chooseSchool(queryClient, push.tenantId);
        router.replace('/resolve');
        return;
      }
      // A school the person no longer belongs to: the inbox of the one shown, not a screen of that school.
      target = { ...push, type: 'other' };
    }
    const needed = pushShell(target, session.shell, session.shells);
    if (needed) {
      setShells(session.shells, needed);
      return;
    }
    if (!session.shell || !pathname.startsWith(`/${session.shell}`)) return;
    pending.current = null;
    const href = pushHref(target, session.shell);
    if (href) router.push(href);
  }, [response, session, signedIn, schools.data, pathname, queryClient, router]);

  return null;
}
