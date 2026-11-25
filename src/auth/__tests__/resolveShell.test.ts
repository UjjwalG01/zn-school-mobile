import type { School } from '../../api/types/tenancy';
import { mayDrive, pickShell, pickTenant, resolveShells } from '../resolveShell';

const perms = (keys: string[], all = false) => ({ all, keys });
const school = (tenantId: string): School => ({
  tenantId,
  name: tenantId,
  status: 'active',
  license: { status: 'active', tierName: null, validUntil: null, expiringSoon: false, modules: [] },
});
const shellsOf = (keys: string[], all = false, driver = false) =>
  resolveShells({ permissions: perms(keys, all), driver });

describe('resolveShells (ARCHITECTURE §3)', () => {
  it('teacher shell for attendance.mark or exam_result.save', () => {
    expect(shellsOf(['attendance.mark'])).toEqual(['teacher']);
    expect(shellsOf(['exam_result.save'])).toEqual(['teacher']);
  });

  it('teacher shell for a user holding every permission', () => {
    expect(shellsOf([], true)).toEqual(['teacher']);
  });

  it('guardian shell for portal.student.read (the guardian role)', () => {
    expect(shellsOf(['portal.student.read', 'portal.fees.read'])).toEqual(['guardian']);
  });

  it('a guardian-only permission set never gets the teacher shell', () => {
    expect(shellsOf(['portal.student.read'])).not.toContain('teacher');
  });

  it('both shells when the user is a teacher and a guardian', () => {
    expect(shellsOf(['attendance.mark', 'portal.student.read'])).toEqual(['teacher', 'guardian']);
  });

  it('no shell → "use the web app" (e.g. an accountant)', () => {
    expect(shellsOf(['finance.payment.create', 'finance.invoice.read'])).toEqual([]);
  });

  it('driver shell when the login has a driver profile', () => {
    expect(shellsOf(['transport.trip.operate'], false, true)).toEqual(['driver']);
  });

  it('no driver shell without a driver profile, even with the key', () => {
    expect(shellsOf(['transport.trip.operate'], false, false)).toEqual([]);
  });

  it('teacher, guardian and driver in that order when a user holds all three', () => {
    expect(shellsOf(['attendance.mark', 'portal.student.read', 'transport.trip.operate'], false, true)).toEqual([
      'teacher',
      'guardian',
      'driver',
    ]);
  });
});

describe('mayDrive (ask the server for a driver profile only when it can exist)', () => {
  it('true with the key and the transport licence', () => {
    expect(mayDrive(perms(['transport.trip.operate']), ['transport'])).toBe(true);
  });

  it('false without the transport licence', () => {
    expect(mayDrive(perms(['transport.trip.operate']), [])).toBe(false);
  });

  it('false for a platform admin (all: true)', () => {
    expect(mayDrive(perms(['transport.trip.operate'], true), ['transport'])).toBe(false);
  });

  it('false without the driver key', () => {
    expect(mayDrive(perms(['attendance.mark']), ['transport'])).toBe(false);
  });
});

describe('pickShell', () => {
  it('keeps the persisted shell while it is still available', () => {
    expect(pickShell(['teacher', 'guardian'], 'guardian')).toBe('guardian');
    expect(pickShell(['teacher', 'driver'], 'driver')).toBe('driver');
  });

  it('falls back to the first available shell', () => {
    expect(pickShell(['teacher'], 'guardian')).toBe('teacher');
    expect(pickShell(['teacher'], 'driver')).toBe('teacher');
    expect(pickShell(['teacher', 'guardian'], null)).toBe('teacher');
  });

  it('is null when nothing is available', () => {
    expect(pickShell([], 'teacher')).toBeNull();
  });
});

describe('pickTenant', () => {
  it('0 schools → none', () => {
    expect(pickTenant([], 't1')).toEqual({ kind: 'none' });
  });

  it('1 school → auto-select', () => {
    expect(pickTenant([school('t1')], null)).toEqual({ kind: 'selected', tenantId: 't1' });
  });

  it('many schools and no stored choice → picker', () => {
    expect(pickTenant([school('t1'), school('t2')], null)).toEqual({ kind: 'choose' });
  });

  it('many schools and a still-valid stored choice → that school', () => {
    expect(pickTenant([school('t1'), school('t2')], 't2')).toEqual({ kind: 'selected', tenantId: 't2' });
  });

  it('a stored school that is no longer listed is never used', () => {
    expect(pickTenant([school('t1'), school('t2')], 'gone')).toEqual({ kind: 'choose' });
    expect(pickTenant([school('t1')], 'gone')).toEqual({ kind: 'selected', tenantId: 't1' });
  });
});
