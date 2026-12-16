// Push devices (backend ENDPOINTS.md §7f, ADR-0069). A device belongs to a person, not a school: no `tenantId`.
import { apiDelete, apiPost } from './client';

/** `POST /portal/devices` — 204; a token registered to someone else moves to the caller. */
export const registerDevice = (token: string, platform: 'ios' | 'android') =>
  apiPost<void>('/portal/devices', { token, platform }, { skipTenant: true });

/** `DELETE /portal/devices` — 204; a token that is not the caller's is quietly nothing. */
export const unregisterDevice = (token: string) =>
  apiDelete<void>('/portal/devices', { skipTenant: true }, { token });

/** `POST /portal/devices/release` — 204, no sign-in: for a sign-out after the session died (Transport Phase 6 fix A). */
export const releaseDevice = (token: string) =>
  apiPost<void>('/portal/devices/release', { token }, { skipTenant: true, public: true });
