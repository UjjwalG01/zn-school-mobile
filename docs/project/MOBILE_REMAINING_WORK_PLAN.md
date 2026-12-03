---
description: Plan for the remaining mobile work after the 2026-12-02 scan: Transport 5.4-5.6, B22, then the rest.
purpose: One place another session can continue from; updated after every step.
access: Read
---

# Mobile: finish Transport 5.4–5.6, then B22, then the remaining work

Once approved, the first action copies this plan into the mobile repo as
`zn-school-mobile/docs/project/MOBILE_REMAINING_WORK_PLAN.md`. That file is not protected, and it is the plan's lasting home. It gets updated after every step so another session can pick up the work.

## Context

A read-only scan from another session listed what is still pending in the mobile app. The owner asked for three things, in this order: (1) check who owns the uncommitted Transport 5.4 work, then finish 5.4 and move on to 5.5 and 5.6; (2) build B22, the school's today; (3) the remaining tasks. Re-checked in this session (2026-12-02):

- **5.4 ownership: settled.** The files were last changed 2026-11-26 at 19:03. No live session is older than 11 hours (peers -4f, -de, -a0), and no doc records who started the work. **Owner decision: adopt it.**
- **The scan's "still needed" list for 5.4 is out of date.** The uncommitted work already has the location and notification permission prompts (`src/features/driver/actions.ts` `askPermissions`), the disclosure (`disclosureAccepted`, an Alert shown once per signed-in person, key `zn-tracking-disclosure`), the sign-out and school-switch block plus the confirm that names unsent points (`src/components/AccountActions.tsx`), a text for every `TrackingProblem` including a new `clock` problem (`TrackingBanner.tsx`), the trip screen, the working-hours screen and tab, and "Continue on this phone". The driver isolation test was already committed (`src/features/driver/__tests__/isolation.test.ts`). It scans the source folders, so it covers the new files automatically.
- **EAS:** the project is already linked (`app.config.ts` projectId `96bf9255-…`, `eas.json` has `development`, `staging` and `production` profiles). **Owner decision: the owner logs in, then Claude runs the build.**
- **B22:** the backend already has `SettingsService.today(tenantId)` (`apps/api/src/settings/settings.service.ts:65`), and attendance, leave and the driver portal use it. Only the read endpoint is missing. The web hook `useSchoolToday` (`apps/web/src/lib/tenant-display-context.ts:19`) computes the date in the browser, so it gives mobile nothing. **Owner decision: no ADR.**
- **Peer constraint:** session -a0 holds `zn_school_test` for a full serial e2e run, and it has edited about 150 API and web files. `apps/api/src/settings/` is clean in git, so B22 doesn't touch -a0's files. The B22 e2e waits until -a0 frees the database (check `pg_stat_activity` first).

## Phase A: finish 5.4 (mobile repo)

A1. **Baseline.** Run `pnpm typecheck`, `pnpm lint` and `pnpm test` on the adopted work, and record the results. In this shell, use `pnpm exec` or `node node_modules/jest/bin/jest.js` with `NODE_PATH=node_modules/.pnpm/node_modules`, because `npx jest` can print nothing.

A2. **Fix two bugs found in the adopted code** (Static):
- **5.4-B1, the `clock` warning flickers.** `uploader.ts:86` sets `problem: 'clock'` after an upload with a `future` rejection. Then `task.ts:47` sets `problem: null` on every new fix, which comes at most 30 s later. The banner alternates between the warning and "tracking on". Fix: the task clears every problem except `clock`, and the uploader clears `clock` when an accepted batch has no `future` rejection.
- **5.4-B2, sign-out and school switch get past the tracking block.** The block and the unsent-points confirm live only in `AccountActions`. `useSignOut()` is also called in `app/(context)/resolve.tsx`, `school-picker.tsx`, `school-unavailable.tsx`, `use-web.tsx` and `no-school.tsx`, and `openPicker` in `school-unavailable.tsx` and `use-web.tsx`. A tracking driver sent to `resolve` or `school-unavailable` (profile or licence taken away) can sign out with no confirm, and that wipes the unsent points. Fix at the root: move `refusedWhileTracking` and the flush-then-confirm into one shared hook next to `useSignOut` (`src/auth/useSignOut.ts`, e.g. `useConfirmSignOut`, plus a guarded switch helper), and have all six screens use it. `AccountActions` loses its local copy.

A3. **Review the rest** of `TripScreen.tsx`, `WorkingHoursScreen.tsx`, the `_layout.tsx` tab rule and the i18n keys (en and ne have the same keys). Fix only what is wrong.

A4. **Tests.** Haiku writes and runs them from a Sonnet brief. The main session reviews the raw logs and mutation-checks B1, B2, the disclosure, the sign-out refusal and the unsent count. Then the full suite, typecheck, lint, and an Android bundle export.

A5. **Design pass** on the three driver screens with the `impeccable` skill: critique only, and apply what the owner accepts. Plan §8 deferred this to 5.4.

A6. **Docs:** a new `TRANSPORT_DRIVER_PLAN.md` §12 "5.4 as built" (adopted from the 2026-11-26 session, B1 and B2, checks), the status line in §Status, and the web repo `docs/project/bus-tracking/transport-progress-handover.md` status row. **Commit on the owner's word.**

## Phase B: EAS development build

B1. The owner runs `! npx eas-cli login` in this session.
B2. Claude runs `npx eas-cli build --profile development --platform android` from the mobile repo and passes on the install link. Nothing in `eas.json` or `app.config.ts` changes.
B3. The owner installs it. Until 5.6 is run, nothing counts as working on a phone.

## Phase C: 5.5, the contract check over HTTP

- The phone stack: container `zn-mobile-test-api` on `192.168.1.65:3411`, DB `zn_school_mobile_test` (approved P5-7; no other DB or container). It may need a `docker start` after a Docker Desktop restart. Check `netstat` first, and never touch 3001 or 5173.
- Make all eight `/portal/driver/*` calls of `src/api/driver.ts` (me, trips, start, complete, working-hours open, session end, resume, locations batch) as `phone.driver@` and `phone.driver2@`, plus the 403 cases (`phone.notdriver@`, `phone.default@`). Also: a `future` timestamp rejection, a batch after a session ends, and a repeated start (idempotent).
- Record each request and its answer, redacted, in a new §13 of `TRANSPORT_DRIVER_PLAN.md`. Any difference from the typed API is a mobile fix or a backend request.

## Phase D: 5.6, the phone run sheet

New `docs/project/driver-phone-run-sheet.md`, in the style of `guardian-phone-run-sheet.md`. It covers every item in plan §5: screen off 20 min, standing 10 min, airplane mode 15 min then drain, app swiped away, phone restart, token refresh mid-trip, an admin ending tracking and switching it on again, sign-out refused, permission withdrawn, a battery-saver phone. It also adds B1, B2, the disclosure on first start, and "Continue on this phone". The owner runs it and the results are written into the sheet.

## Phase E: B22, the school's today

E1. **Backend (web repo).** Add `@Get('today') @PortalRoute('guardian') @RequireTenantMembership()` in `apps/api/src/settings/tenant-settings.controller.ts` that returns `{ today: await this.settings.today(tenantId) }`. It reuses the existing service, with no cache and no new permission. Add one row to `docs/api/ENDPOINTS.md` §4. Extend `apps/api/test/settings.e2e-spec.ts`: staff 200, guardian 200, non-member 403, value equals the timezone-derived date. Run that one spec on `zn_school_test` only, after -a0 frees it. Then rebuild the phone-stack image (covered by P5-7) so 3411 serves it. Commit on the owner's word.

E2. **Mobile.** Add `getSchoolToday` beside the existing settings call in `src/api/`. Add `useSchoolToday()` in `src/features/queries.ts` next to `useCalendar()`, with the `daily` stale class and a refetch when the app comes to the foreground. `DateConfigGate` waits for today as well as the calendar, so there's one gate and no fallback to the phone's date (the date plan's "no workaround" rule). Replace the `todayIso()` call sites in production code (14 lines: guardian Attendance, Calendar, Home; teacher Academic hub, Assignments, attendance ClassList and Roster, calendar board, Home) and wrap each of those screens in `DateConfigGate`. The driver screens already use `me.today`. `todayIso` stays only for tests, or gets deleted if nothing else uses it. Tests use fake timers, as the date plan §9 says.

E3. **Docs.** `date-calendar-config-audit-plan.md` §8 marks Phase 3 built and §11 marks B22 Accepted, with the live call as evidence. `API_CONTRACT.md` gets the endpoint row. `BACKEND_PREREQUISITES.md` §20 is **protected**, so its diff is shown before it's applied.

## Phase F: the remaining work (each item waits for its own go)

| # | Item | Blocker / owner input |
|---|---|---|
| F1 | Correct the stale docs: `project-status.md` (login does send `clientType: 'mobile'`, Guardian V1 is built, M1/M3/M4); `API_CONTRACT.md` Transport section. `roadmap.md` is protected, so its diff is shown first | none |
| F2 | Marks entry respects `isOptional` / `includeInResults`; exam routine screen for `GET /portal/teacher/exam-routines` (B21) | verify the shapes on 3411 first |
| F3 | Date Phases 2, 4, 5 and 6 (gate on the remaining screens, BS month stepper, Nepali digits, hardening); checks C-D1 to C-D3 as live calls on 3411 | V-DEV device run |
| F4 | BT4 (`staleWeakSeconds`) and BT5 (driver notified on re-open), backend | optional; owner go |
| F5 | Transport Phase 6: push registration (`expo-notifications`, `POST /portal/devices`) and the guardian live bus, which must check `last_captured_at >= trip.actual_start` | **P3-1 trip direction (migration + ADR change)** |
| F6 | Biometric unlock (`expo-local-authentication`, already installed) and change password | owner go |
| F7 | Release readiness P4.1–P4.6: staging and production builds, which migrations each environment has | **crash provider, minimum OS, signing** |
| F8 | Owner's manual items: Nepali native review, itemised teacher phone results, month stepper lower limit, plain-403 cache-wipe check, guardian run G7 | owner |

## Bugs and risks to report (CLAUDE.md item 9)

1. **5.4-B1** clock-warning flicker (Phase A2). Static.
2. **5.4-B2** the tracking block can be bypassed from the context screens, which wipes unsent points without a confirm (Phase A2). Static.
3. "Today" comes from the phone's clock in 14 places, so the roster can offer dates the server refuses (`ATTENDANCE_INVALID_DATE`). Fixed by Phase E.
4. Marks entry ignores `isOptional` and `includeInResults`, so optional subjects may show for every student (F2). Unverified on a phone.
5. ~~The count of dropped GPS points is kept in memory only.~~ Fixed 2026-12-03: kept on the tracking record (`TRANSPORT_DRIVER_PLAN.md` §12.2).
6. Out-of-date status lines and a contract with no Transport section (F1). The repo rule allows calling only documented endpoints.
7. The disclosure is an `Alert`, not its own screen. That's fine for ADR-0099 D9, but the full text needs checking against Play's prominent-disclosure wording before any release (F7).

## Rules that hold throughout

- Commits only on the owner's word. Protected files (`app.config.ts`, mobile `CLAUDE.md`, `.claude/`, `ARCHITECTURE.md`, `BACKEND_PREREQUISITES.md`, `roadmap.md`) only after their diffs are shown and approved.
- Don't touch -a0's files or `zn_school_test` while -a0 holds it. Never use the dev DB or the owner's dev servers.
- Haiku writes and runs the tests. The main session reviews them and mutation-checks.

## Verification

- Phase A: full `pnpm test`, typecheck, lint, Android bundle export; mutations on B1, B2, the block and the confirm.
- Phase B: the build URL, and the APK installed by the owner.
- Phase C: every driver call recorded with its request and answer against 3411.
- Phase E: the settings e2e spec passes on `zn_school_test`; a live `GET /settings/tenant/today` on 3411 as a teacher and as a guardian; mobile tests with fake timers across the device's midnight.
- Nothing is called "working on a phone" until the owner's run-sheet results are recorded.

## Progress

| Step | State |
|---|---|
| Plan written | Done 2026-12-02 |
| A 5.4 (adopted, B1 + B2 fixed) | Built and tested 2026-12-02: 179 tests in the driver/sign-out suites, 7 of 7 mutations caught; committed d8e95c5; `TRANSPORT_DRIVER_PLAN.md` §12. A5 design pass not run yet |
| B EAS build | Queued 2026-12-02 on the `ar-admin` account (`builds/b7aadb1e-…`); EAS created a **new Android keystore**, so uninstall the old dev build before installing |
| C 5.5 contract | Passed over HTTP 2026-12-02, `TRANSPORT_DRIVER_PLAN.md` §13 |
| D 5.6 run sheet | Written: `implementation-plan/driver-phone-run-sheet.md`; not run |
| E1 B22 backend | `GET /settings/tenant/today` + ENDPOINTS §4 row; settings e2e 9/9 on `zn_school_test`, mutation caught; uncommitted. Committed `9031c60`. On 3411 since 2026-12-02 (image `mobile-test-20261202` from a clean worktree of `9031c60`; DB migrated 292 to 304 after a backup); teacher and driver live calls 200; guardian call open (owner's login) |
| F1 stale docs | Done 2026-12-02: `project-status.md` (login, guardian screens, phase rows), `GUARDIAN_V1_PLAN.md` status, `API_CONTRACT.md` driver line. `roadmap.md` (protected) diff waits for the owner |
| F2a optional subjects | Done 2026-12-02: `isOptional`/`includeInResults` typed; Submit does not need every student for an optional subject; two info notes (en, ne). Flags seen live on 3411 (no optional subject in the test data). 7 tests added (Haiku); 4 of 4 mutations caught; full suite 125 / 1146, typecheck clean, lint 0 errors. Uncommitted |
| A5 design pass | Critique 2026-12-02 (detector clean, about 26/40); owner accepted fixes 1-4, built 2026-12-03 (`TRANSPORT_DRIVER_PLAN.md` §12.1); not on a phone |
| A5 follow-ups | iOS Location Services text + lost count kept across a restart, 2026-12-03 (`TRANSPORT_DRIVER_PLAN.md` §12.2); 6 of 6 mutations caught; not on a phone |
| P3-1 trip direction | ADR-0105 built and committed 2026-12-03 (backend 03ddd7a, 8d85748; mobile 51c5cbc); phone stack image `mobile-test-20261203`, PH-R1 afternoon/evening runs are drop (stops reversed). Not on a phone |
| E2 B22 mobile | `getSchoolToday`, `useSchoolTodayQuery`/`useSchoolToday`, `DateConfigGate` waits for today, `useTeacherMyClasses()` reads it itself; Roster, calendar board, teacher Home, guardian Attendance/Calendar/Home use it; no `todayIso()` left in screens (only `formatTimestamp`'s same-day check). Full suite 125 suites / 1140 tests green, typecheck clean, lint 0 errors; 5 of 5 mutations caught (one only after an added test); docs: date plan §8/§11, `API_CONTRACT.md`, `UI_SYSTEM.md`. `BACKEND_PREREQUISITES.md` §20 (protected) awaits the owner |
