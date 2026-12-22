import {
  adIsoToBs,
  BS_MAX_YEAR,
  BS_MIN_YEAR,
  bsToAdIso,
  daysInBsMonth,
  formatAlternateDate,
  BS_MONTHS,
  formatDate,
  formatDayMonth,
  formatMonth,
  formatTimestamp,
  shiftIsoDate,
  shiftMonth,
  toIsoDate,
} from '../date';
import { setLocale } from '../../i18n';

describe('shiftMonth / formatMonth', () => {
  it('moves by whole months across year ends', () => {
    expect(shiftMonth('2026-10', -1)).toBe('2026-09');
    expect(shiftMonth('2026-10', 1)).toBe('2026-11');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-10', -12)).toBe('2025-10');
    expect(shiftMonth('2026-10', 0)).toBe('2026-10');
  });

  it('leaves a malformed month unchanged', () => {
    expect(shiftMonth('2026-1', 1)).toBe('2026-1');
    expect(shiftMonth('', 1)).toBe('');
    expect(formatMonth('2026-13')).toBe('2026-13');
    expect(formatMonth('nope')).toBe('nope');
  });

  it('names the AD month', () => {
    expect(formatMonth('2026-10')).toBe('October 2026');
    expect(formatMonth('2026-01')).toBe('January 2026');
  });
});

describe('formatDayMonth', () => {
  it('gives the AD day and the first three letters of the month', () => {
    expect(formatDayMonth('2026-03-01', 'gregorian')).toEqual({ day: '01', month: 'Mar' });
    expect(formatDayMonth('2026-12-25', 'gregorian')).toEqual({ day: '25', month: 'Dec' });
  });

  it('gives the BS day and month name for a school on the Nepali calendar', () => {
    const bs = adIsoToBs('2026-10-23')!;
    expect(formatDayMonth('2026-10-23', 'nepali')).toEqual({
      day: String(bs.date).padStart(2, '0'),
      month: BS_MONTHS[bs.month]!.slice(0, 3),
    });
  });

  it('falls back to AD outside the BS range, and returns a malformed date as it came', () => {
    expect(formatDayMonth('1900-01-05', 'nepali')).toEqual({ day: '05', month: 'Jan' });
    expect(formatDayMonth('nope', 'gregorian')).toEqual({ day: 'nope', month: '' });
  });
});

describe('shiftIsoDate', () => {
  it('moves by whole days across month and year ends', () => {
    expect(shiftIsoDate('2026-10-21', -1)).toBe('2026-10-20');
    expect(shiftIsoDate('2026-10-21', 1)).toBe('2026-10-22');
    expect(shiftIsoDate('2026-10-01', -1)).toBe('2026-09-30');
    expect(shiftIsoDate('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftIsoDate('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('knows leap years', () => {
    expect(shiftIsoDate('2024-03-01', -1)).toBe('2024-02-29');
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('moves by several days, and by zero', () => {
    expect(shiftIsoDate('2026-10-21', -7)).toBe('2026-10-14');
    expect(shiftIsoDate('2026-10-21', 0)).toBe('2026-10-21');
    expect(shiftIsoDate('2026-10-21', -365)).toBe('2025-10-21');
  });

  it('leaves a malformed date unchanged', () => {
    expect(shiftIsoDate('not-a-date', 1)).toBe('not-a-date');
    expect(shiftIsoDate('', 1)).toBe('');
  });
});

describe('formatTimestamp', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2024, 3, 13, 12, 0) }); // local time, so the test is timezone-proof
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows only the time for today, zero-padded', () => {
    expect(formatTimestamp(new Date(2024, 3, 13, 9, 5).getTime(), 'gregorian')).toBe('09:05');
    expect(formatTimestamp(new Date(2024, 3, 13, 23, 59).getTime(), 'nepali')).toBe('23:59');
  });

  it('prefixes the date in the tenant calendar for any other day', () => {
    const yesterday = new Date(2024, 3, 12, 18, 30).getTime();
    expect(formatTimestamp(yesterday, 'gregorian')).toBe('2024-04-12 18:30');
    expect(formatTimestamp(yesterday, 'nepali')).toBe('2080-12-30 18:30');
  });
});

describe('formatTimestamp in the school zone (fix F)', () => {
  // 2026-12-03 18:30 UTC is 00:15 on 2026-12-04 in Asia/Kathmandu (UTC+05:45).
  const ms = Date.UTC(2026, 11, 3, 18, 30);
  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses the school zone for both the time and the "is it today" check', () => {
    jest.useFakeTimers().setSystemTime(Date.UTC(2026, 11, 3, 19, 0)); // Kathmandu 12-04 00:45: same day
    expect(formatTimestamp(ms, 'gregorian', 'Asia/Kathmandu')).toBe('00:15');

    jest.useFakeTimers().setSystemTime(Date.UTC(2026, 11, 4, 19, 0)); // Kathmandu 12-05 00:45: another day
    expect(formatTimestamp(ms, 'gregorian', 'Asia/Kathmandu')).toBe('2026-12-04 00:15');
  });

  it('shows the school zone time on a phone set to another zone', () => {
    jest.useFakeTimers().setSystemTime(Date.UTC(2026, 11, 3, 19, 0));
    expect(formatTimestamp(ms, 'gregorian', 'Pacific/Kiritimati')).toBe('08:30');
    expect(formatTimestamp(ms, 'gregorian', 'Pacific/Pago_Pago')).toBe('07:30');

    jest.useFakeTimers().setSystemTime(Date.UTC(2026, 11, 4, 11, 0));
    expect(formatTimestamp(ms, 'gregorian', 'Pacific/Kiritimati')).toBe('2026-12-04 08:30');
    expect(formatTimestamp(ms, 'gregorian', 'Pacific/Pago_Pago')).toBe('2026-12-03 07:30');
  });

  it('falls back to the phone zone for an invalid zone', () => {
    expect(formatTimestamp(ms, 'gregorian', 'Not/AZone')).toBe(formatTimestamp(ms, 'gregorian'));
  });
});

describe('date module', () => {
  it('uses the local date parts, not UTC', () => {
    expect(toIsoDate(new Date(2024, 3, 13, 23, 59))).toBe('2024-04-13');
  });

  it('converts AD to BS (Baisakh 1, 2081 = 2024-04-13; month is 0-indexed)', () => {
    expect(adIsoToBs('2024-04-13')).toEqual({ year: 2081, month: 0, date: 1 });
  });

  it('round-trips BS to AD', () => {
    expect(bsToAdIso(2081, 0, 1)).toBe('2024-04-13');
  });

  it('exposes the converter bounds instead of hardcoding them', () => {
    expect(BS_MIN_YEAR).toBe(2000);
    expect(BS_MAX_YEAR).toBe(2090);
    expect(daysInBsMonth(2081, 0)).toBeGreaterThanOrEqual(29);
  });

  it('formats in the tenant calendar as YYYY-MM-DD', () => {
    expect(formatDate('2024-04-13', 'gregorian')).toBe('2024-04-13');
    expect(formatDate('2024-04-13', 'nepali')).toBe('2081-01-01');
  });

  it('falls back to AD outside the BS range or for malformed input', () => {
    expect(formatDate('1900-01-01', 'nepali')).toBe('1900-01-01');
    expect(formatDate('not-a-date', 'nepali')).toBe('not-a-date');
  });

  it('gives the alternate calendar text for the secondary line', () => {
    expect(formatAlternateDate('2024-04-13', 'gregorian')).toBe('2081-01-01');
    expect(formatAlternateDate('2024-04-13', 'nepali')).toBe('2024-04-13');
    expect(formatAlternateDate('1900-01-01', 'gregorian')).toBeNull();
  });
});

describe('Nepali month names', () => {
  afterEach(() => setLocale('en'));

  it('names the AD month in Nepali, and keeps the full name in formatDayMonth', () => {
    setLocale('ne');
    expect(formatMonth('2026-10')).toBe('अक्टोबर 2026');
    expect(formatDayMonth('2026-10-21', 'gregorian')).toEqual({ day: '21', month: 'अक्टोबर' });
  });
});
