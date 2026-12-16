import { readPushData, pushHref, pushShell } from '../pushModel';

describe('readPushData', () => {
  it('returns null for null, non-object and a missing type', () => {
    expect(readPushData(null)).toBeNull();
    expect(readPushData(undefined)).toBeNull();
    expect(readPushData('transport_trip_started')).toBeNull();
    expect(readPushData(42)).toBeNull();
    expect(readPushData({ referenceId: 'x' })).toBeNull();
    expect(readPushData({ type: '' })).toBeNull();
  });

  it('reads non-string fields as null', () => {
    expect(readPushData({ type: 'notice_published', referenceId: 7, tenantId: { id: 't' } })).toEqual({
      type: 'notice_published',
      referenceId: null,
      tenantId: null,
    });
  });

  it('keeps string fields as they are', () => {
    expect(readPushData({ type: 'transport_trip_started', referenceId: 's1', tenantId: 't1' })).toEqual({
      type: 'transport_trip_started',
      referenceId: 's1',
      tenantId: 't1',
    });
  });
});

describe('pushHref', () => {
  const push = (type: string, referenceId: string | null = null) => ({ type, referenceId, tenantId: null });

  it('opens the child screen for a guardian transport_trip_started with a referenceId', () => {
    expect(pushHref(push('transport_trip_started', 'stu-1'), 'guardian')).toEqual({
      pathname: '/guardian/bus/[studentId]',
      params: { studentId: 'stu-1' },
    });
  });

  it('opens the child screen for a guardian transport_stop_arriving', () => {
    expect(pushHref(push('transport_stop_arriving', 'stu-1'), 'guardian')).toEqual({
      pathname: '/guardian/bus/[studentId]',
      params: { studentId: 'stu-1' },
    });
  });

  it('sends a guardian transport_tracking_interrupted to the inbox', () => {
    expect(pushHref(push('transport_tracking_interrupted', 'trip-1'), 'guardian')).toBe('/guardian/inbox');
  });

  it('sends a guardian transport push without a referenceId to the inbox', () => {
    expect(pushHref(push('transport_trip_started', null), 'guardian')).toBe('/guardian/inbox');
  });

  it('sends a guardian notice_published to the inbox', () => {
    expect(pushHref(push('notice_published', 'stu-1'), 'guardian')).toBe('/guardian/inbox');
  });

  it('sends a teacher transport push to the notifications screen', () => {
    expect(pushHref(push('transport_trip_started', 'stu-1'), 'teacher')).toBe('/teacher/more/notifications');
  });

  it('returns null for a driver', () => {
    expect(pushHref(push('transport_trip_started', 'stu-1'), 'driver')).toBeNull();
  });

  it('returns null without a shell', () => {
    expect(pushHref(push('transport_trip_started', 'stu-1'), null)).toBeNull();
  });
});

describe('pushShell', () => {
  const push = (type: string) => ({ type, referenceId: 'stu-1', tenantId: null });

  it('moves a teacher who is also a guardian to the guardian shell for a child transport push', () => {
    expect(pushShell(push('transport_trip_started'), 'teacher', ['teacher', 'guardian'])).toBe('guardian');
  });

  it('stays put for a guardian-only person, a teacher-only person, a staff-only push and a non-transport push', () => {
    expect(pushShell(push('transport_trip_started'), 'guardian', ['guardian'])).toBeNull();
    expect(pushShell(push('transport_trip_started'), 'teacher', ['teacher'])).toBeNull();
    expect(pushShell(push('transport_tracking_interrupted'), 'teacher', ['teacher', 'guardian'])).toBeNull();
    expect(pushShell(push('notice_published'), 'teacher', ['teacher', 'guardian'])).toBeNull();
  });
});
