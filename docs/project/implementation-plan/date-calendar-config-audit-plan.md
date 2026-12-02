---
description: Phase 0 plan for the mobile date and calendar configuration audit: the tenant settings source of truth, the mobile date inventory, the proposed centralized architecture, backend asks and the phased roadmap.
purpose: One reviewable document the owner approves (or changes) before any date or calendar code is written; ends at an approval gate.
access: Read
---

**Status, 2026-11-02.** Phase 0 (audit) is done and the owner has decided the five open questions (§0). **Phase 1 is built** (the blocking date-config gate, §0.1): unit-tested, not run on a device, wired into no screen yet. **The calendar work is NOT complete and must not be reported as complete** until the device run and the three backend contract checks in §11 pass. Evidence for the audit is **Static** (code and docs read in this repo and `zn-school-platform-v1`); no live API call and no device run. Items marked UNVERIFIED need a check before they are relied on.

**Constraints.** The backend owns every date and setting; mobile consumes `GET /settings/tenant` and adds no setting of its own. No new package, no native module, no second date module (`src/lib/date.ts` stays the one). Wire format stays AD `YYYY-MM-DD` (dates) and UTC ISO-8601 (timestamps). No protected file is edited without approval.

# Date & Calendar Configuration — Audit and Plan

## 0. Owner decisions (2026-11-02) and what they change

| # | Question | Decision | Effect on the plan |
|---|---|---|---|
| 1 | On-screen calendar for a Nepali-calendar school | Nepali (BS) dates on screen, as mobile does now | Web shows AD plus a BS tooltip; mobile stays BS. Recorded as a deliberate difference from web. |
| 2 | Date order (`locale`) | Keep `YYYY-MM-DD` | `locale` and `numberFormat` are **not** read. No `TenantSettings` change for them. |
| 3 | Source of "today" | A date the **server** supplies | Only `GET /attendance/staff/self` returns `today` today. No general source exists → **backend request §0.2**. Until it is built, device-local `todayIso()` stays and is a known limit (no workaround is added). |
| 4 | Config cannot load | **Block the screen** | `DateConfigGate` (§0.1). No `'gregorian'` fallback survives once screens use the gate. |
| 5 | BS date picker | **Yes, in scope** | Built in JavaScript from `calendarModel` / `MonthGrid` and `nepali-date-converter` (already installed). A native picker package would be a new native module (CLAUDE.md §4) and is **not** proposed. Phase 4. |

Consequence for the original design: with decisions 2 and 3 the device never needs `timezone` or `locale`, so the config stays **one value, `calendarPreference`**. The "change every `date.ts` signature to take a config object" step is **dropped**; functions keep taking `calendar`.

### 0.1 Phase 1 — built (2026-11-02)

- `useCalendar()` in `src/features/queries.ts`: returns the tenant's `CalendarPreference`, never a default; throws outside the gate.
- `DateConfigGate` in `src/components/DateConfigGate.tsx`: renders children only when `GET /settings/tenant` data exists. Loading → full-screen spinner. First load failed → full-screen message with **Try again** (offline gets the "could not reach the server" text). A 401 or other session-layer error renders nothing (the session layer already handles it). Cached settings (persisted 7 days) pass straight through, so the block only appears on a first-ever load or a first load that failed.
- It reuses `queryView` (`QueryState.tsx`), `MessageScreen`, `Button` and existing strings; no new i18n key.
- Per screen, not per shell: the tab bar (Profile, Sign out) stays reachable when settings fail.
- Tests: `src/components/__tests__/DateConfigGate.test.tsx` (loaded, loading, failed then retry, offline, handled error, throws outside the gate).
- **Not done in Phase 1 (by design):** no screen uses the gate yet. Phase 2 wraps each date-bearing screen and replaces the 8 `?? 'gregorian'` fallbacks and the 9 raw `data?.calendarPreference` reads (17 call sites; list in §3).

### 0.2 Backend request B22 (recorded in `docs/backend/BACKEND_PREREQUISITES.md` §20 on 2026-11-02 with the owner's approval; the backend repo has not seen it)

**B22: the school's today** (full text in `BACKEND_PREREQUISITES.md` §20). Need: a cheap read that returns the school's current date in the tenant timezone, so mobile never derives "today" from the device clock. Options: (a) **recommended** `GET /settings/tenant/today` → `{ today: 'YYYY-MM-DD' }` (tenant timezone, same as `SettingsService.today()`), small enough to use the `daily` stale class and refetch on foreground; (b) add `today` to `GET /settings/tenant` (rejected: that query is the `reference` class, 6 h stale, so "today" would go stale); (c) echo the resolved date in each date-defaulting response (`my-classes`, calendar). Also needed: confirm whether `GET /attendance/staff/self?month=` can take a date range for BS months (§7), and the shape of `enrolledAt` and `publishedAt` nullability. Contract rule: dates AD `YYYY-MM-DD`; guardian and teacher audiences both allowed.

## Audit report

Confirmed findings, assumptions and recommendations are labelled separately.
### 1. Source of truth — web/backend flow (Confirmed, Static)

`Admin web → tenant_settings → GET /settings/tenant → web hooks → web date utils`

| Setting | Field / values | Admin screen (web) |
|---|---|---|
| Calendar | `calendarPreference`: `'gregorian' \| 'nepali'` (pg enum, default gregorian) | School Setup › Academic › Calendar Preference (`AcademicTab.tsx:68-92` → `PATCH /settings/tenant`) |
| Date order | `locale`: `en-GB` / `en-US` / `en-CA` via system-config (DD/MM, MM/DD, YYYY-MM-DD); `PATCH /settings/tenant` accepts any string (looser) | Admin › System Configuration › Global Config › Date Format (`GlobalConfigTab.tsx:162-178`) |
| Timezone | `timezone`: free text, default `Asia/Kathmandu`, no IANA validation | Platform admin only (`TenantSettingsPage.tsx`) |
| Number format | `numberFormat`: Intl locale, default `en-US`; backend PDFs only | Platform admin only |

- DB: `tenant_settings` (1 row/tenant, RLS, audited), nullable columns, defaults resolved in `SettingsService` (`settings.service.ts:25-32`, defaults `platform-default-settings.ts:9-14`). Calendar, date order, timezone, number format are **four separate settings**; there is **no separate date-format string** beyond `locale`.
- API: `GET /settings/tenant?tenantId=` → `{timezone, calendarPreference, numberFormat, locale, currencyCode}`, defaults already applied; allowed for guardians via `@PortalRoute('guardian')`. **Not** in `/identity/me` or `/tenancy/my-schools`. No backend cache, no replica routing → changes are visible on the next read.
- Wire contract: date-only = AD `YYYY-MM-DD` strings; timestamps = ISO-8601 UTC (`Z`); BS only at the display/entry edge. "Today" on the server = tenant-timezone day (`SettingsService.today()`).
- Web consumption: `lib/calendar.ts` (one module, `nepali-date-converter`), `DateField` (AD value, AD/BS toggle seeded by `initialCalendar`), `DateDisplay` (**always AD in `locale` order + BS tooltip**), `TenantDisplayProvider` (timezone+locale, refresh only on demand).
- Doc gap: `docs/settings/DATE_AND_CALENDAR_SETTINGS.md` is a **0-byte stub**; no ADR for date settings (ADR-0064 D6 is the nearest).

### 2. Mobile consumption of tenant config (Confirmed)

- One query: `useTenantSettings` (`src/features/queries.ts:10-24`), key `[tenantId,'tenant-settings']`, `staleTime` reference (6 h), persisted 7 days, dropped by tenant prefix on school switch/forbidden/logout.
- Type `TenantSettings` (`src/api/types/settings.ts`) keeps **only** `calendarPreference` + `currencyCode`; `timezone`, `locale`, `numberFormat` are returned by the API but **ignored**.
- Resolve gate (`app/(context)/resolve.tsx`) does **not** wait for settings; each screen fetches and chooses its own fallback.
- Failure handling: none (no retry UI). Guardian screens silently fall back to `'gregorian'` (7 files); teacher screens get `undefined` and hide dates; `useCalendarBoard` and `OfflineBanner` are the only places that wait. This contradicts the brief's "do not silently fall back".

### 3. Mobile inventory (required table, one row per finding)

Columns: File path | Component/function | Date usage | Current behavior | Required change | Priority. Rows (file:line from the audit):

| File | Item | Usage | Current | Required change | Pri |
|---|---|---|---|---|---|
| `src/lib/date.ts` | `todayIso`/`toIsoDate` | date-only "today" | device-local, ignores tenant `timezone` | server-supplied today (B22, Phase 3) | P1 |
| `src/lib/date.ts:95` | `formatMonth` | month label | AD + English only | calendar-aware, i18n month names (Phase 4-5) | P1 |
| `src/lib/date.ts` | `formatDate`/`formatDayMonth`/`formatTimestamp` | display | always `YYYY-MM-DD`; English month abbreviations; ignores `locale`/`timezone`; timestamp uses device tz | keep `YYYY-MM-DD` and device tz for instants (decision 2); Nepali month names via i18n (Phase 5) | P2 |
| `src/lib/date.ts:69` | `isIsoDate` | validation | shape-only (`2026-99-99` passes; `shiftIsoDate` silently normalises) | real-date validation | P2 |
| `src/features/calendar/calendarModel.ts:60-100` | `monthOf`/`usesBs`/`layoutMonth` | grid nav | `MonthRef` has no calendar tag; BS inferred from year 2000–2090 | tag `MonthRef` with calendar | P1 |
| `src/features/guardian/GuardianHomeScreen.tsx:107-126` | `CalendarBlock` | grid init | `useState(monthOf(today, calendar))` with `'gregorian'` fallback; if settings arrive late for a BS school the AD month 2026 renders as BS 2026 (57 yrs off); `move` loses today selection | derive month from loaded config; wait for config | P1 |
| `src/features/guardian/AttendanceScreen.tsx:41,126-139` | month stepper | month nav | AD month/label; rows in BS | calendar-aware month, BS→AD range | P1 |
| `src/features/guardian/CalendarScreen.tsx:21-45` | month nav | month nav | AD-only, unbounded navigation | reuse `calendarModel` + bounds | P1 |
| `src/features/guardian/childModel.ts:25-29` | `monthRange` | API range | AD month only | add BS-month→AD from/to | P1 |
| `src/features/guardian/ChildProfileScreen.tsx:54` | `enrolledAt.slice(0,10)` | date-only from API | UTC date if value is a timestamp → 1 day early for Kathmandu 00:00–05:45 | confirm backend shape; parse via date module | P1 (verify) |
| `src/features/teacher/attendance/RosterScreen.tsx:90-144` + `attendanceModel.ts:234` | default date, `dateBounds` | date input | device "today" → may offer dates server rejects (`ATTENDANCE_INVALID_DATE`) | server "today" (Phase 3) | P1 |
| `ClassListScreen.tsx:30`, `AcademicHubScreen.tsx:55`, `AssignmentsScreen.tsx:22`, `HomeScreen.tsx:113` | `useTeacherMyClasses(todayIso())` | API date | key rolls at device midnight | server "today" (Phase 3) | P1 |
| `src/features/teacher/selfAttendance/MyAttendanceScreen.tsx:95-101` | month stepper | month nav | server month/today (good) but AD label vs BS rows | calendar-aware label; BS month needs from/to (backend ask if `month=` only) | P1 |
| `src/features/teacher/calendar/useCalendarBoard.ts` | board | grid | correct pattern (waits, derives each render); `anchor` untagged | keep as the model; tag anchor | P2 |
| `src/components/DateStepper.tsx` | `DateStepper` | date input | day ±1, no jump-to-date, no month/year picker | BS-aware JavaScript picker (decision 5, Phase 4) | P2 |
| `src/components/DateBadge.tsx` | `DateBadge` | display | English abbr, uppercase | Nepali month names via i18n | P2 |
| `src/features/calendar/MonthGrid.tsx` | grid | display | Latin digits, Sunday-first hard-coded, `isToday` device today | tenant today; week-start from tenant (`week_start_day` exists) | P2 |
| `src/features/guardian/NoticesScreen.tsx:23`, `GuardianInboxScreen.tsx:35`, `teacher/notifications/NotificationsScreen.tsx:44`, `teacher/calendar/CalendarSections.tsx:66` | `Date.parse` → `formatTimestamp` | timestamps | device tz; null `publishedAt` possible in `api/portal.ts:93` → "NaN" | tenant tz; null guard | P2 |
| `src/features/teacher/home/sections/ChartsSection.tsx:86` | `formatMonth` | label | AD only | via calendar-aware formatter | P2 |
| `src/api/portal.ts:116-119` | `getGuardianAttendance` | API range | dates not `encodeURIComponent`'d | encode | P2 |
| `src/features/calendar/calendarModel.ts:110` | `upcomingItems` | sort | `localeCompare` tie order | code-point compare | P2 |
| `src/features/guardian/GuardianHomeScreen.tsx:36-39` | greeting | hour | device hour | tenant tz (optional) | P2 |
| `src/i18n/*` | month names/digits | i18n | only weekday names localised; no Nepali months or Devanagari digits | add keys/digit map | P2 |
| tests | `RosterScreen`/`ClassListScreen`/`AssignmentsScreen` tests use real `todayIso()` (midnight flake); no non-default `TZ` run; no guardian Attendance/Calendar tests | | | fake timers + TZ matrix | P2 |

Verified clean: no `toLocale*String`, no `toISOString`, no `new Date('YYYY-MM-DD')` UTC parse, no `getTimezoneOffset`; `Intl` only for device-locale detection. API date params are AD `YYYY-MM-DD` everywhere (already matches the backend contract). **No P0.**

### 4. Calendar support & dependency assessment

- Gregorian/Nepali **display** works for date-only labels (`formatDate`, `formatDayMonth`, teacher calendar grid, guardian Home grid). **Month navigation** is BS-aware only on the teacher board and guardian Home; AD-only on guardian Attendance, guardian Calendar, My Attendance, Charts.
- `nepali-date-converter ^3.4.0` is the only date dependency; same package as web/backend, BS 2000–2090, **returns wrong dates out of range instead of throwing** (guarded in `lib/date.ts`). No native date picker, no BS entry control exists. No new library is needed or proposed.
- No timezone library or `Intl` timezone work is needed: "today" will come from the server (decision 3); instants (timestamps) stay device-local, which is correct for an instant.

### 5. Gaps / inconsistencies web ↔ backend ↔ mobile

1. Web on-screen dates are always **AD** (locale order) with a BS tooltip; backend PDFs follow `calendarPreference`; **mobile shows BS on-screen for nepali schools**. Decided: mobile keeps BS on screen (§0, decision 1).
2. `locale` (date order) is not read by mobile; mobile always prints `YYYY-MM-DD`.
3. `timezone` not read by mobile; "today" and timestamps use device tz (web has the same `todayIso()` weakness).
4. Settings doc is an empty stub; `API_CONTRACT.md:69` names only Teacher Home as a consumer; `guardian-portal-implementation-plan.md:291,297-310` has the wrong key/class and field list vs code.
5. `PATCH /settings/tenant` accepts any `locale`; `UpdateSchoolSetupDto` declares the four fields but the service appears to ignore them (not run to confirm) — backend/web issues, reported only.
6. Web `DateField` ignores a late-arriving `initialCalendar` (same class of bug as mobile finding B).

### 6. Architecture (approved with the decisions in §0)

Principle: **no new provider, no new store, no new dependency, no mobile-only setting.**

- **A. Config source** = the existing `useTenantSettings` query (`[tenantId,'tenant-settings']`, reference class, persisted). The only value mobile consumes is `calendarPreference` (+ `currencyCode`, unchanged). `DateConfigGate` blocks a screen until it exists; `useCalendar()` hands it to the screen. No fallback calendar.
- **B. Utilities** = still the one module `src/lib/date.ts`; functions keep taking `calendar`. Additions by phase: `isRealIsoDate` (reject `2026-99-99`), calendar-aware `formatMonth` and a BS-month → AD `from`/`to` range, Nepali month names and digits through i18n, `MonthRef` tagged with its calendar, `useSchoolToday()` once B22 exists. Screens call these only.
- **C. Components:** `DateStepper`, `DateBadge`, `MonthGrid`/`calendarModel` consume the calendar; one shared calendar-aware month stepper replaces the three hand-built AD steppers (guardian Attendance, guardian Calendar, My Attendance), following `useCalendarBoard`; a JavaScript BS-aware date picker (decision 5) is built from `calendarModel`/`MonthGrid` and used where `DateStepper` is too slow (Roster date).
- **D. API consistency:** requests stay AD `YYYY-MM-DD`; responses stay UTC ISO; BS exists only for display, picker entry, and turning a BS month into an AD window.
- **E. Config changes:** a web change reaches mobile at the next stale refetch (6 h), foreground refetch (throttled 1 min) or pull-to-refresh; no push. School switch already clears by tenant prefix and the gate re-evaluates for the new school. Load failure on a first load blocks the screen with Try again (decision 4); later refetch failures keep the cached value.

### 7. Backend/API changes required

- **Settings: none.** `GET /settings/tenant` already returns what mobile reads.
- **B22 (§0.2): the school's today.** Needed for decision 3. Not built; no workaround is added.
- To confirm with the backend: `enrolledAt` is date-only or a timestamp; guardian `publishedAt` can be null; whether `GET /attendance/staff/self` can take a date range, since it takes only an AD `?month=` and a BS month does not align with it.
- Reported only (web repo, not ours): `PATCH /settings/tenant` accepts any `locale`; `UpdateSchoolSetupDto` declares date fields the service appears to ignore; `docs/settings/DATE_AND_CALENDAR_SETTINGS.md` is empty.

### 8. Phase-wise roadmap

| Phase | Work | State |
|---|---|---|
| 0 | Audit and owner decisions | **Done** 2026-11-02 |
| 1 | Foundation: `DateConfigGate`, `useCalendar`, tests | **Built** 2026-11-02; unit-tested; no screen uses it yet |
| 2 | Gate rollout and correctness: wrap every date-bearing screen, replace the 17 `calendarPreference` reads and the 8 `'gregorian'` fallbacks; fix the guardian Home cold-start mismatch (finding B, tag `MonthRef` with its calendar); `enrolledAt` (C) once the shape is confirmed; bound the guardian calendar navigation; update the screen tests that mock settings | Next |
| 3 | Server "today": `useSchoolToday()` replaces `todayIso()` at its 9 production call sites (roster default and bounds, `my-classes`, calendar, guardian attendance month) | **Built 2026-12-02** (B22 exists): `useSchoolTodayQuery`/`useSchoolToday` in `src/features/queries.ts`; `DateConfigGate` waits for it; `useTeacherMyClasses()` reads it itself; no screen calls `todayIso()` (only `formatTimestamp`'s same-day check). Unit-tested (1139 tests), not run on a device; live call on the phone stack pending its image rebuild |
| 4 | Month navigation and entry: shared calendar-aware month stepper (BS month → AD range) for guardian Attendance, guardian Calendar, My Attendance and the Charts label; BS-aware date picker in JavaScript | After 2 |
| 5 | Nepali month names and digits (i18n), `DateBadge`, week-start from the tenant | After 4 |
| 6 | P2 hardening: `isRealIsoDate`, `encodeURIComponent` on `getGuardianAttendance`, null `publishedAt`, `localeCompare` tie order, midnight-flaky tests (fake timers) | Any time |
| 7 | Docs: `API_CONTRACT.md`, `UI_SYSTEM.md`, `project-status.md` kept current each phase; correct the stale lines in `guardian-portal-implementation-plan.md` (§6 settings key and class) | Each phase |

Dropped by the decisions: the Hermes `Intl` timezone spike, the `date.ts` signature change, reading `locale`/`timezone`/`numberFormat`.

Each phase ends with the CLAUDE.md §8 gate: `pnpm lint`, `pnpm typecheck`, `pnpm test`, then an Android dev build against the **test** backend.

### 9. Testing strategy

Jest per phase. `date.ts`: {gregorian, nepali} × BS month lengths 29–32, BS range edges 2000 and 2090, out-of-range fallback, and the same suite under another device `TZ` (the arithmetic uses local date parts, so it must not move). Fake timers in every test that touches `todayIso` or `useSchoolToday`. Component tests: gate loading, failed, retry, offline (done, Phase 1); late settings arrival on guardian Home; tenant switch; request serialization stays AD. Manual: dev build with one Nepali-calendar school and one Gregorian school on the test backend; flip the calendar on web and pull to refresh.

### 10. Final report

- **Already works:** one AD-canonical date module, BS display, DST- and timezone-safe local-part arithmetic, the teacher calendar board (waits for the setting), server month and today in My Attendance, tenant-prefixed cached settings cleared on switch and logout.
- **Missing:** a general server "today"; blocking on a failed settings load (Phase 2 rollout); BS month navigation on four screens; Nepali month names and digits; a BS date picker.
- **Inconsistent:** web shows AD plus a BS tooltip while mobile shows BS (decided, §0); month label AD vs row dates BS on three screens; seven guardian screens fall back to Gregorian silently while teacher screens hide dates.
- **Files and APIs to change:** §3 table; `GET /settings/tenant` unchanged; B22 new.
- **Next step:** Phase 2, then Phase 3 when B22 exists. **Open:** the backend must accept B22, and checks C-D1 to C-D3 plus the device run (§11) must pass before this work is called complete.

## Basis and evidence

Static reads of this repo and `zn-school-platform-v1` (settings controller and service, `tenant_settings` schema, web `calendar.ts`, `DateField`, `DateDisplay`, `docs/api/ENDPOINTS.md`). Phase 1: `pnpm typecheck` and the gate tests pass; not run on a device. UNVERIFIED: the shapes in §7, finding B and C (reasoned from the code, not reproduced), and everything on a phone.

## 11. Verification tasks and completion criteria (open)

The date and calendar work is **not complete**. It becomes complete only when every row below is **Passed** with its evidence written in this table (or, for the C-D checks, in `BACKEND_PREREQUISITES.md` §20). Unit tests and a green `pnpm test` do not close any row. A failed row reopens the phase it blocks.

| ID | Task | Blocks | How it is checked | State |
|---|---|---|---|---|
| **V-DEV** | Device run: on the owner's Android phone against the **test** backend, with one Nepali-calendar school and one Gregorian school: (1) every wrapped screen shows BS (or AD) dates and month labels that agree with each other; (2) flip `calendarPreference` on the web, pull to refresh, and the app follows; (3) first launch with no network and no cached settings shows the blocking Try again screen, and recovers on retry; (4) switch school and see the other school's calendar, never the previous one; (5) the guardian Home calendar shows the right month on a cold start. Record the build, date and result per item | Calling Phase 2 and every later phase done | Owner-run walkthrough, results written here | **Open** (no screen uses the gate yet, so nothing is runnable until Phase 2) |
| **C-D1** | `enrolledAt` is a date or a timestamp (`BACKEND_PREREQUISITES.md` §20) | Phase 2 item `enrolledAt` | Live call on the test API | **Open** |
| **C-D2** | Guardian notice `publishedAt` nullability | Phase 6 item null `publishedAt` | Live call on the test API | **Open** |
| **C-D3** | `GET /attendance/staff/self` range support | Phase 4 My Attendance BS month | Live call on the test API | **Open** |
| **B22** | Backend builds the school's-today read | Phase 3 | A live call returning `{ today }` for both audiences (the owner ruled no ADR is needed, 2026-12-02) | **Built 2026-12-02** in the backend (`GET /settings/tenant/today`, settings e2e 9/9 on `zn_school_test`, uncommitted); live call on the phone stack 2026-12-02: teacher and driver 200 `{ today: "2026-12-02" }` (the school's Asia/Kathmandu date), no token 401; **the guardian call is open** (needs the owner's guardian login) |

Rules while these are open: no workaround is added for B22 (the device date stays and is documented as a known limit); `enrolledAt` keeps its current code but is listed as unverified; My Attendance keeps its Gregorian month stepper; `project-status.md` must keep saying "built and unit-tested, not run on a device" for every phase.
