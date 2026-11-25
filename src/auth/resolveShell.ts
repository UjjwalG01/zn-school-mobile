// Context resolution (ARCHITECTURE §3) as pure functions. Everything here is a UX hint; the
// backend authorizes every call (ADR-0038).
import type { MyPermissions, School } from '../api/types/tenancy';
import type { Shell } from './tenantStore';

/** A holder of either permission can do teacher work (B5 assignments are not available yet). */
export const TEACHER_PERMISSIONS = ['attendance.mark', 'exam_result.save'] as const;

/** Held by a guardian in a school (the six `portal.*` keys of a guardian role; GV-D2). An account that is also a teacher gets both shells. */
export const GUARDIAN_PERMISSION = 'portal.student.read';

/** Held by a driver (platform role `default_driver`), and by school administrators, who are no driver. */
export const DRIVER_PERMISSION = 'transport.trip.operate';

export interface ShellInput {
  permissions: MyPermissions;
  /** The login has a driver profile in this school (`GET /portal/driver/me`). The key alone opens nothing. */
  driver: boolean;
}

/** Worth asking for a driver profile. Not for `all`: the server never takes a platform admin for a driver. */
export const mayDrive = (permissions: MyPermissions, licenseModules: readonly string[]): boolean =>
  !permissions.all && permissions.keys.includes(DRIVER_PERMISSION) && licenseModules.includes('transport');

/** Shells the user can use in the selected school. Empty = "use the web app". */
export function resolveShells({ permissions, driver }: ShellInput): Shell[] {
  const shells: Shell[] = [];
  if (permissions.all || TEACHER_PERMISSIONS.some((key) => permissions.keys.includes(key))) {
    shells.push('teacher');
  }
  if (permissions.keys.includes(GUARDIAN_PERMISSION)) shells.push('guardian');
  if (driver) shells.push('driver'); // last, so it is nobody's first screen by accident
  return shells;
}

/** Keeps the persisted shell if still available; otherwise the first available one. */
export function pickShell(available: readonly Shell[], persisted: Shell | null): Shell | null {
  if (persisted && available.includes(persisted)) return persisted;
  return available[0] ?? null;
}

export type TenantSelection =
  | { kind: 'none' } // 0 schools → "no school access"
  | { kind: 'selected'; tenantId: string } // stored choice still valid, or the only school
  | { kind: 'choose' }; // several schools and no valid stored choice → picker

export function pickTenant(schools: readonly School[], storedTenantId: string | null): TenantSelection {
  if (schools.length === 0) return { kind: 'none' };
  if (storedTenantId && schools.some((school) => school.tenantId === storedTenantId)) {
    return { kind: 'selected', tenantId: storedTenantId };
  }
  const [only] = schools;
  return schools.length === 1 && only ? { kind: 'selected', tenantId: only.tenantId } : { kind: 'choose' };
}
