# Handover: Transport Phase 6 follow-up fixes (2026-12-03)

Session held by the owner mid-work. Pick up from **Next steps**. Plan context: `TRANSPORT_GUARDIAN_PLAN.md`; backend part
`zn-school-platform-v1/docs/project/bus-tracking/transport-phase6-guardian-plan.md`.

## Committed

| Repo | Commit | What |
|---|---|---|
| mobile | `5de92fa` | 6b push registration, tap routing, token removal on sign-out |
| backend | `6b7ab08` | 6b push `data` carries `tenantId` |
| mobile | `2423fd6` | 6c bus card + map screen `/guardian/bus/[studentId]`, `react-native-webview` 13.16.1, `leaflet` 1.9.4 devDependency (bundled via `scripts/gen-leaflet.mjs`) |
| backend | `1e06f93` | docs only: ENDPOINTS §7i guardian rows marked built; Phase 6 plan status. A peer's tax-register line in ENDPOINTS.md was left unstaged on purpose |

None of 6b/6c has run on a phone.

## Owner decisions on the follow-up fixes (2026-12-03)

| Fix | Decision |
|---|---|
| A. push token stays registered when the session is already dead at sign-out | Token-only release endpoint, no sign-in, rate-limited |
| B. teacher + parent gets a bus push in the teacher inbox | Phone switches to the guardian shell; no payload change |
| C. trip direction | Fix within ADR-0105 (no "direction required" rule: that would contradict accepted ADR-0105 D2) |
| D. OSM tiles on real devices | Verify on the phone first, then decide on the provider |
| E. bus card can lag the live screen | Refresh the card when the live trip changes |
| F. phone time zone vs school time zone | School time zone on the **bus screens only** now; the rest of the app is a follow-up |

## Built, UNCOMMITTED, NOT TESTED (no tests written yet)

Mobile `tsc --noEmit` clean; backend `tsc --noEmit` clean. No lint, no jest, no e2e run on these changes.

**A (backend)**
- `apps/api/src/communication/notification.service.ts`: `releaseDevice(dto)` deletes `user_devices` by token only.
- `apps/api/src/communication/portal-inbox.controller.ts`: new `PortalDeviceReleaseController`, `POST /portal/devices/release`
  `{ token }`, 204, no JWT, own `AttemptLimiter` 30/min per IP (the shared `@RateLimit` counts per user, so it cannot apply).
- `communication.module.ts`: controller registered.

**A (mobile)**
- `src/api/devices.ts`: `releaseDevice(token)` (`public: true`, `skipTenant: true`).
- `src/features/push/push.ts`: the registered token is also kept in AsyncStorage (`push.token`), so a sign-out after a restart
  still knows it; `unregisterPush(live = true)` uses DELETE when live, release when the session is dead.
- `src/auth/logout.ts`: always `await unregisterPush(remote)` (before it skipped when `remote` was false).
- Not done (by choice): a retry when the release call fails offline; the next sign-in on the phone takes the token over anyway.

**B (mobile)**
- `src/features/push/pushModel.ts`: pure `pushShell(push, shell, shells)` returns `'guardian'` for a child transport push when
  the person is in another shell and has the guardian shell.
- `src/features/push/PushHandler.tsx`: calls `setShells(session.shells, needed)` and waits; the shell guard redirects to
  `/guardian`, then the existing path pushes the bus screen. Server still checks the guardian link on every call.

**C (backend)**
- `apps/api/src/transport/trips/schedule-replan.service.ts`: new private `lateDirection(...)`, called from `replan` before the
  early return. When a schedule's direction changes, its `scheduled` trips whose planned start has passed (driver not started)
  now take the new direction if they still had the old one; audited as `transport_trip.update`; counted in `updated`.
  Known gap left: a coming trip skipped as `past` inside the main loop (new end time already passed) still keeps its direction.

**E (mobile)**
- `src/features/guardian/bus/queries.ts`: `useChildBusLive` invalidates the summary query (exact key `…'bus'`) whenever the
  live `trip id:status` changes, including the first read and the trip ending.

## Session 2 (2026-12-03, continued)

- **F built** (uncommitted): `formatTimestamp(ms, calendar, timeZone?)` in `src/lib/date.ts` (private `zonedParts`, falls back to
  the phone on an invalid zone); `TenantSettings.timezone?`; `BusCard.tsx` and `BusScreen.tsx` pass `useTenantSettings().data?.timezone`.
  Mobile tsc clean. Hermes `timeZone` support still to check on the phone.
- **C bug fixed**: `lateDirection` also rewrote never-started `scheduled` trips of EARLIER days (no "not run" status exists).
  Now bounded by `plannedEnd >= now()`, the same rule as driver-portal `startableAt`. API tsc clean.
- Tests (Haiku-written, re-run and reviewed): mobile 6 test files, full suite 133 suites / 1235 green, tsc + eslint clean;
  mutations 7/7 caught (release vs DELETE, stored-token read, logout dead-session call, pushShell, E invalidation, F zone time,
  F zone "today"; F cases checked under `TZ=UTC` because this machine is already in Kathmandu). Backend: communication e2e
  53/53 (cases at communication.e2e-spec.ts:1541-1608; the rate-limit test assumes 3 earlier limiter hits), transport-trips
  72/72 (needs `--testTimeout=90000`; cases :3211-3299); prettier + eslint clean on changed files. Backend mutations: the
  `plannedEnd >= now()` bound is caught (2 failed / 70 passed). **Still owed:** clean mutations for `releaseDevice` and for
  the `lateDirection` call. Two attempts failed whole suites, which proves nothing: attempt 1 broke compilation, and attempt 2
  overlapped a peer session's `fees-reports-outstanding` e2e run on `zn_school_test`. Rerun them only when
  `pg_stat_activity` shows zero and no peer jest is running, or on a private copy of the DB. Mutations that compile:
  `dto.token + 'x'` in the release `where`; `const late = 0 && await this.lateDirection(`.
- Mobile repo now vendors `.claude/skills/impeccable` (engine 0.1.32, copied from web HEAD as in web commit `e8834f5`),
  `.claude/agents/impeccable-*.md` (5) and `.claude/skills/unslop` (jlwin/unslop_ai 1.8.5, MIT, LICENSE included);
  `.gitattributes` got `*.cmd text eol=crlf`. Uncommitted.

## Not started (before session 2)

- **F**: plan was: add `timezone?: string` to `TenantSettings` (`src/api/types/settings.ts`; backend field is `timezone`), give
  `formatTimestamp` (`src/lib/date.ts:171`) an optional `timeZone` that uses `Intl.DateTimeFormat(..., { timeZone, hourCycle: 'h23' })`
  parts for both the time and the "is it today" check, falling back to the phone on an invalid zone; pass it only from
  `BusCard.tsx:37` and `BusScreen.tsx:52` (`useTenantSettings()` in `src/features/queries`). Check Hermes on Android honours
  `timeZone` on the phone.
- **D**: phone check of OSM tiles (Wi-Fi and mobile data); provider decision after.

## Next steps

1. Build F as above.
2. Haiku subagents write and run tests (main session reviews logs and mutation-checks):
   - backend e2e (test DB `zn_school_test` only, one spec per process): release route 204 for any/unknown token, no JWT needed,
     429 after 30/min, a released token no longer receives fan-out; replan: late scheduled trip gets the new direction, a
     hand-set direction stays, a started trip is untouched, audit row written.
   - mobile jest: `unregisterPush(false)` calls release, token read from storage after restart, repeat sign-out is a no-op;
     `pushShell` cases (guardian-only, teacher-only, dual role, non-transport push); E invalidation on trip start/status/end;
     F formatting with differing phone and school zones and around midnight.
3. Docs: backend ENDPOINTS.md §7f (release route), mobile `API_CONTRACT.md`, `TRANSPORT_GUARDIAN_PLAN.md`, `project-status.md`.
4. Lint both repos (scope prettier to changed files only; never all of `apps/api/src`, never the whole mobile repo).
5. Commit each fix separately on the owner's word, staging by file/hunk (peers have uncommitted work in the backend tree).
6. Owner: FCM v1 key into EAS, new EAS dev build (webview is native), rebuild the phone test API image (needs 6b `tenantId` +
   the release route), then the phone run: push, dual-role routing, map tiles, card status, times, background stop, sign-out.

## Still open from earlier

- Teacher+parent: notifications of other types still go to the inbox of the shell shown.
- Worktree `zn-wt-trip-direction` still exists.
- No PushHandler test for the school switch.
