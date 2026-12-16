// Where a tapped push goes (owner decision G6-4, TRANSPORT_GUARDIAN_PLAN §6b). Pure, so the rule is tested without a phone.
import type { Shell } from '../../auth/tenantStore';
import { GUARDIAN_INBOX_HREF, guardianBusHref } from '../guardian/routes';

/** The push `data` the backend sends (notification-fanout): `referenceId` is the student for a guardian's transport push. */
export interface PushData {
  type: string;
  referenceId: string | null;
  tenantId: string | null;
}

const str = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/** The push `data` as received; anything missing or of the wrong type reads as null. */
export function readPushData(data: unknown): PushData | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const type = str(record.type);
  return type ? { type, referenceId: str(record.referenceId), tenantId: str(record.tenantId) } : null;
}

/** A guardian's transport notice names a child (`transport_tracking_interrupted` names a trip and goes to staff). */
const isChildTransport = (type: string) => type.startsWith('transport_') && type !== 'transport_tracking_interrupted';

/**
 * The shell a tap needs first, or null to stay: a child's transport notice is a guardian's, so a person who is also a teacher
 * and has the teacher shell open is moved to the guardian shell (fix B). The server still checks the guardian link on every call.
 */
export function pushShell(push: PushData, shell: Shell | null, shells: readonly Shell[]): Shell | null {
  return isChildTransport(push.type) && shell !== 'guardian' && shells.includes('guardian') ? 'guardian' : null;
}

/**
 * The screen a tap opens in the shell now shown: a guardian's transport notice opens that child's bus screen (Phase 6c),
 * anything else the shell's inbox. A driver has no inbox: null keeps the app where it is.
 */
export function pushHref(push: PushData, shell: Shell | null) {
  if (shell === 'guardian') {
    return isChildTransport(push.type) && push.referenceId ? guardianBusHref(push.referenceId) : GUARDIAN_INBOX_HREF;
  }
  if (shell === 'teacher') return '/teacher/more/notifications' as const;
  return null;
}
