---
description: Audit of the mobile repo for the bus driver app (Transport Phase 5) and the plan to build it.
purpose: Say what exists, what is missing and what must be decided before any driver code is written.
access: Read
---

# Transport Driver App — Audit and Plan (Transport Phase 5)

## Status

**In progress, updated 2026-12-02.** Decisions answered (§7). BT1, BT2 and BT3 done. **Steps 5.1 (§8), 5.2 and the three fixes (§10), 5.3 (§11) and 5.4 (§12) are built and unit-tested, not run on a phone. 5.5 passed over HTTP (§13); the 5.6 run sheet is written and not yet run.**
The protected documents of §6 were changed on the owner's word (2026-11-25). Backend contract: ADR-0098, ADR-0099, ADR-0100 and `apps/api/src/transport/` in the backend repo (Phases 3 and 4,
committed 2026-11-25). Packages approved by the owner 2026-11-23: `expo-location`, `expo-task-manager`, `react-native-webview`,
`expo-notifications`.

Evidence labels: **Run** = executed on 2026-11-25; **Static** = read in the code; **Docs** = Expo SDK 57 documentation, or the
`expo-location` source on Expo's `main` branch (which may differ from the SDK 57 release); **Unverified** = needs a phone.

---

# 1. State of the repo (Run, 2026-11-25)

| Check | Result |
|---|---|
| Branch | `main`, clean |
| `pnpm lint` | 0 errors, 3 old warnings (`CurvedHeader`, `ToastHost`, `MonthGrid`: unused names) |
| `pnpm typecheck` | clean |
| `pnpm test` | 99 of 100 suites, 854 tests passed; the other suite (`TeacherStudentScreen`) did not start (Windows `EPERM` on the Jest cache) and passed 18/18 when run alone |
| Phone | nothing in this plan has run on a phone |

## 1.1 Remaining work elsewhere in the app (not part of this plan)

| Area | Remaining |
|---|---|
| Date and calendar | Phase 1 built; Phases 2 to 6 not started; B22 and checks C-D1 to C-D3 open |
| Guardian | Built; the phone run on `guardian-phone-run-sheet.md` is not recorded here |
| Push | No registration: `expo-notifications` is not installed, `POST /portal/devices` is never called (Transport Phase 6) |
| Session | Biometric unlock and change password not built; the Nepali text has had no native review |
| Release | Signing, crash reporting, minimum OS and staging builds open (`V1_DELIVERY_PLAN.md` P4.x) |
| Stale documents | `project-status.md` says login does not send `clientType: 'mobile'`; `src/api/identity.ts` does. `API_CONTRACT.md` and `roadmap.md` know nothing of Transport |

---

# 2. Audit: what the driver app needs

## 2.1 Exists and is reused (Static)

| Need | Reuse |
|---|---|
| Login by phone or e-mail, 7-day mobile session, activation by code | `api/identity.ts`, `app/(auth)/*` |
| HTTP, refresh, error mapping | `api/client.ts`, `api/errors.ts` |
| School choice, cache isolation | `auth/session.ts`, `schoolActions.ts`, `queryKeys.ts` |
| Screens | `Screen`, `Card`, `Button`, `Banner`, `StatusBadge`, `SelectField`, `QueryState`, `OfflineBanner`, `ProfileScreen` |
| UUID, storage, phone name | `lib/uuid.ts`, AsyncStorage, `Constants.deviceName` (`expo-constants`); no `expo-device` |
| Notification bell | `NotificationBell`; an unknown type already lists as "other" |

## 2.2 Missing

| # | Missing | Where |
|---|---|---|
| M1 | A `driver` shell: type, stored value, resolution, redirect, switcher label, audience | `tenantStore`, `resolveShell`, `resolve.tsx`, `ShellSwitcher`, `features/types.ts`, `i18n` |
| M2 | `app/driver/*` screens, typed `/portal/driver/*` requests | new |
| M3 | Location task, queue, uploader, start/stop control | new |
| M4 | `expo-location`, `expo-task-manager`, their app config, and a new development build (native code: the current build cannot load them) | `package.json`, `app.config.ts` (protected) |
| M5 | Written exceptions for "no polling" and "no offline writes before M6" (ADR-0099 D8) | `.claude/rules/api-and-data.md` §4, §6; `ARCHITECTURE.md` §6 (protected); `DATA_ACCESS.md` |
| M6 | Transport in the test stack: `zn_school_mobile_test` has 252 migrations, `zn_school_test` 291; container `zn-mobile-test-api` is stopped and its image is from 2026-10-31 | backend repo / Docker |
| M7 | `docs/api/ENDPOINTS.md` in the backend repo has no Transport section, and this repo may call only what it documents | backend repo |

## 2.3 Defects and traps found

| # | Finding | Evidence | Fix |
|---|---|---|---|
| F1 | **`ShellSwitcher` can reach only two shells.** It picks the first other shell, so with three the third is never offered | Static | Offer the next shell in order |
| F2 | **Opening the driver shell without a driver profile wipes the school's cache.** `403 TRANSPORT_NOT_A_DRIVER` raises `forbidden`, which drops the school's cached queries. `tenant_admin` holds `transport.trip.operate`, so every school admin hits it | Static | Add the code to the client's exclusions; the driver shell comes last in the order; a "not set up as a driver" screen |
| F3 | **iOS: a refresh on a locked phone signs the driver out.** Tokens are stored with SecureStore's default `WHEN_UNLOCKED`; `refresh()` turns a failed keystore read into "session over", which logs out. A trip longer than the 15-minute access token would trigger it. Existing code, latent today because nothing runs in the background | Static + Docs; not reproduced | `AFTER_FIRST_UNLOCK` for both tokens; a failed read becomes an unknown outcome (keep the session). Android is not affected |
| F4 | **A background start has no session.** The root layout calls `restoreSession()`; a headless start mounts no view (Docs), so `tenantId` is null and every upload fails | Static + Docs | The task calls `restoreSession()` while the status is `booting` |
| F5 | **The task must be defined at global scope.** Route modules load when views mount, so a task defined in a layout may be missing in a headless start | Docs + Unverified | New root `index.ts`: import the task, then `expo-router/entry`; `package.json` `main` points to it |
| F6 | **A bus that stands still would be reported as silent.** The server's `gpsMinDistanceMeters` (25) passed to the OS as `distanceInterval` yields no fixes while standing; after 60 s the status is weak, after 300 s offline and administrators are alerted | Static | Ask the OS by time only; the app keeps a fix when it moved far enough **or** 30 s passed |
| F7 | **A trip that runs past midnight, or was never completed, locks the driver out.** `GET /portal/driver/trips` lists today's trips only, yet a running trip of any day blocks every start with "complete it first", and the app has no way to find it | Static (backend) | Backend request BT1 |
| F8 | **One bad batch can block the queue.** A 400 or 404 for a batch will never succeed | Static | Drop that batch and count it; keep it only for network, 429 and 5xx |
| F9 | `logout()` and a school switch know nothing of tracking: capture would go on, and points of one school could be sent while another is selected | Static | §4.5 |

---

# 3. Backend requests (the backend repo, each on the owner's word)

| # | Request | Blocks |
|---|---|---|
| **BT1** (built 2026-11-25) | Without a `date`, `GET /portal/driver/trips` also returns the driver's running trips of earlier days (F7) | Phase 5 |
| **BT2** (written 2026-11-25, §7i) | Transport section in `docs/api/ENDPOINTS.md` (at least `/portal/driver/*`) (M7) | Phase 5 |
| **BT3** (done 2026-11-25, §9) | Test stack: migrate `zn_school_mobile_test`, rebuild the image, license Transport, add a driver, vehicle, route and trips (M6) | Phone run |
| BT4 | `me.gps` also returns `staleWeakSeconds`, so the 30 s heartbeat (F6) can follow a school that sets less than 30 | Optional |
| BT5 | A notification to the driver when an administrator switches tracking on again | Optional, with push in Phase 6 |

Built on 2026-11-25 as P4-1: `POST /transport/trips/:id/tracking` opens a new session; the phone sees it in `me.openSession`.

---

# 4. Design

## 4.1 Platform

**Android first.** `startLocationUpdatesAsync` with a foreground service needs only while-in-use permission on Android, not
`ACCESS_BACKGROUND_LOCATION`, and can start only while the app is open (Docs, source on `main`). So:

- no background-location permission and no Play Store background-location declaration;
- tracking starts from a tap, goes on with the screen off, and stops if Android or the driver kills the app. The app resumes it at
  the next opening from `me.openSession`;
- iOS needs "Always" permission, `UIBackgroundModes` and F3. The code stays portable; the iOS switches stay off until asked.

`app.config.ts`: the `expo-location` plugin with `isAndroidForegroundServiceEnabled: true`, plus `POST_NOTIFICATIONS` (asked with
React Native's `PermissionsAndroid`) so Android 13 and later shows the tracking notification (ADR-0099 D9).

Expo Go cannot run this; it needs a development build. `react-native-webview` is not installed in this phase: a driver is sent no
stop coordinates (ADR-0100 D4), so there is nothing to map.

## 4.2 Shell

`driver` when the permission **keys** contain `transport.trip.operate` (not `all`: a platform admin is refused) and the school's
licence lists `transport`. Order: teacher, guardian, driver. Tabs like the guardian's: Trips, Working hours (only when the school
allows it), Profile (the shared screen).

## 4.3 Screens

| Route | Content |
|---|---|
| `app/driver/index` | Today's trips, the tracking banner, "Start" from `startAllowedFrom` |
| `app/driver/trip/[id]` | Stops with planned and arrival times; Start, Complete (both confirm); while running: last fix, last upload, points waiting, points dropped |
| `app/driver/working-hours` | Vehicle choice from `me.vehicles`, start, end, expiry time |
| `app/driver/profile` | The shared Profile |

The planned `active` screen is dropped: a running trip is the trip screen plus the banner on every driver screen. States that must
have words: not a driver, not eligible (`ineligibleReason`), location denied, location services off, precise location off, offline,
**trip running but tracking off** (session ended or expired: "ask your school office to switch tracking on"), and wrong phone time
(fixes refused as `future`).

Before the first start, one screen says what is recorded, when, who sees it, and how it stops (ADR-0099 D9).

## 4.4 GPS (`src/features/driver/gps/`)

| File | Rule |
|---|---|
| `task.ts` | `defineTask`; restores the session (F4), thins the fixes (F6), queues them, uploads |
| `queue.ts` | **One AsyncStorage key per point** (`gpsq:<tenantId>:<sessionId>:<sequence>`): the task and the uploader never rewrite the same value, so nothing is lost in a race. Cap 2,000 points or 6 h; oldest dropped and counted |
| `uploader.ts` | Single flight, oldest first, batches of 100, one session per batch. A 200 removes the whole batch, refused points included. Network, 429, 5xx: keep, next try 5 s → 2 min later. 400, 404: drop and count (F8). 401 or 403: keep, stop trying until the app is opened |
| `controller.ts` | Start and stop the OS updates from `me.gps`; resume; follow `me` at app start, foreground and pull-to-refresh |

- `sequence` = `Date.now() * 100 + i`: increasing across restarts without a stored counter. `capturedAt` is the fix's own time.
- No upload timer: each new fix triggers the next try, when its backoff is over. A standing bus still gives a fix every 30 s.
- 10 s fixes give 6 requests a minute; the server allows 30.
- `sessionOpen: false` stops capture; the queue of that session drains for up to 24 h (ADR-0099 D5).
- `batteryPct` is not sent: `expo-battery` is not an approved package and the field is optional.
- Starting, completing and working hours stay online-only. The server makes repeats safe, so a lost answer is retried by the driver.

## 4.5 Leaving

| Event | Rule |
|---|---|
| Sign out, switch school or shell while tracking | Refused with a message: complete the trip or end working hours first. Switching shell is allowed (tracking and its notification go on) |
| Sign out with unsent points | One upload try, then a confirm that names the number; the queue is wiped |
| Session expired (forced) | Capture stops; the queue stays, because the server accepts it for 24 h only from the same driver; another driver's upload is a 404 and is dropped (F8) |
| School no longer selected | The uploader sends only points whose `tenantId` is the selected school |

---

# 5. Steps and acceptance

| Step | Builds | Done when |
|---|---|---|
| 5.0 | Answers to §7; BT1, BT2; protected-file diffs approved | Owner |
| 5.1 | F1, F2, F3, shell (M1), typed API, `driver` i18n en/ne | Unit tests; three-shell switching; a 403 not-a-driver keeps the cache |
| 5.2 | Packages, `app.config.ts`, `index.ts`; new development build | `expo-doctor`, Android bundle exports. The EAS build is the owner's |
| 5.3 | `queue`, `uploader`, `task`, `controller` | Unit tests: cap and age drop, ack clearing, backoff, 400/404 drop, two sessions never in one batch, school mismatch not sent, headless restore, `sessionOpen: false`, standing heartbeat, wipe on sign-out |
| 5.4 | Screens, disclosure, states, §4.5 | Screen tests; driver isolation test (no staff, teacher or guardian route), like `guardian/__tests__/isolation.test.ts` |
| 5.5 | Contract check against the test API over HTTP (BT3) | Every `/portal/driver/*` call recorded with request and answer |
| 5.6 | Run sheet for the phone | The owner runs it; nothing is claimed as working on a phone before that |

Run sheet must include: screen off 20 min; standing 10 min; airplane mode 15 min then drain; app swiped away; phone restart; token
refresh during a trip; an administrator ending tracking and switching it on again; sign-out refused while tracking; location
permission withdrawn mid-trip; a battery-saver phone (Xiaomi, Oppo, Vivo kill services).

Tests are written and run by Haiku, reviewed and mutation-checked by the main session, as in the backend phases.

# 6. Protected files to change (diffs shown first)

`app.config.ts` (plugin, permission); `CLAUDE.md` §1 and §5 (drivers; the GPS exception); `.claude/rules/api-and-data.md` §4 and §6;
`.claude/rules/mobile-frontend.md` §8 (the guardian tabs already sit outside the registry; the driver's would too);
`docs/architecture/ARCHITECTURE.md` §3 and §6; `docs/backend/BACKEND_PREREQUISITES.md` (BT1 to BT5); `docs/project/roadmap.md`.
Diffs shown 2026-11-25. **Applied on the owner's word the same day:** all documents (also `ARCHITECTURE.md` §4). The `app.config.ts`
diff was applied with step 5.2.

Not protected: `API_CONTRACT.md`, `DATA_ACCESS.md`, `project-status.md`. `eas.json` needs no change.

# 7. Decisions

All answered by the owner on 2026-11-25 **as recommended**; step 5.1 may start.

| # | Question | Answer |
|---|---|---|
| P5-1 | Android only for the first driver release? | Yes |
| P5-2 | Foreground service without background-location permission: tracking stops if the app is killed, until it is opened again | Yes |
| P5-3 | Build BT1 and BT2 in the backend repo first? | Yes |
| P5-4 | May the protected files of §6 be changed (diffs shown first)? | Yes |
| P5-5 | Refuse sign-out and school switch while tracking (§4.5)? | Yes |
| P5-6 | Leave out `batteryPct`, the `active` screen and `react-native-webview` in this phase? | Yes |
| P5-7 | May Claude migrate `zn_school_mobile_test`, rebuild the test image and recreate the test container (BT3)? | Yes; no other database or container |
| P5-8 | Who makes the EAS development build? | The owner (their Expo account) |

# 8. Step 5.1 as built (2026-11-25)

| Item | Built |
|---|---|
| Shell (M1) | `driver` in `tenantStore`, `resolveShell` (key `transport.trip.operate`, not `all`, licence `transport`; last in the order), `resolve.tsx`, `app/driver/` (tabs Trips and Profile). `features/types.ts` is unchanged: like the guardian's, the driver tabs sit outside the feature registry |
| F1 | `ShellSwitcher` opens the next shell in order |
| F2 | `TRANSPORT_NOT_A_DRIVER` no longer raises `forbidden`, so the school's cache stays. The "not set up" text was replaced by §10.2 |
| F3 | Tokens stored `AFTER_FIRST_UNLOCK`; a keystore that cannot be read keeps the session. iOS keeps the old setting on an entry stored before this, until the next sign-in |
| Typed API | `src/api/driver.ts`, all eight calls. The licence number and expiry are left out (never shown, so never cached on disk) |
| Texts | `shell.driver`, `driver.*` in en and ne (the Nepali has had no native review) |
| Trips tab | Who drives, and why they may not. Trips, Start and tracking come with 5.4 |
| No bell | The server sends a driver no transport notification yet (BT5) |

Checks (2026-11-25): 106 suites, 905 tests (33 new, written by Haiku, reviewed, the full suite re-run by the main session); 20 mutations, all caught (two survived first and got `resolve-driver.test.tsx`); typecheck clean; lint 0 errors and the 3 old warnings; the Android bundle exports. **Not run on a phone.** The design skills were not run on the placeholder Trips tab; they apply to the real screens in 5.4.

Decision 4b (refuse sign-out and school switch while tracking) is built with 5.3 and 5.4: nothing tracks yet.

The known gaps of this step (token save failure, driver key without a profile, trips after midnight) were fixed the same day: §10.

# 9. Phone test stack (BT3, 2026-11-25)

API `http://192.168.1.65:3411` (container `zn-mobile-test-api`, image `zn-school-api:mobile-test-20261203b` (backend main `bffc253` + uncommitted guardian transport endpoints), previous ones kept stopped as `zn-mobile-test-api-20261203` and `-20261202`, database
`zn_school_mobile_test`, 304 migrations since 2026-12-02; backup `db-backups/zn_school_mobile_test-pre-0303-2026-12-02.dump` in the backend repo; the old container is kept stopped as `zn-mobile-test-api-20261125c`). School "portal-teacher school" is licensed for Transport: Bus 1 and Bus 2, route PH-R1 with
three stops, trips to 2026-12-08 (05:00, 12:00 and 17:00 for driver one; all day for driver two), working hours on. Password as the
other phone accounts (`TEACHER_APP_PLAN.md` §6.2). Guardian (Phase 6, 2026-12-03): phone `9801234501`, same password, guardian of
Anil Rai, who rides PH-R1 both ways from Stop B (assignment from 2026-12-01).

| Account | Expect |
|---|---|
| `phone.driver@example.com` | Driver shell only; today's trips |
| `phone.driver2@example.com` | Teacher and driver shells |
| `phone.notdriver@example.com` | "Use the web app" (no driver profile) |
| `phone.default@example.com` | Teacher only, no driver shell |

Run over HTTP on 2026-11-25: `GET /portal/driver/me` and `/trips` 200 for both drivers, 403 `TRANSPORT_NOT_A_DRIVER` without a profile, 403
`HTTP_FORBIDDEN` without the key; `my-schools` lists `transport`. The other six calls were not made there (step 5.5). The stop
coordinates are placeholders (27.700 to 27.718, 85.300): move them in the web app before testing arrivals.

# 10. Fixes asked by the owner on 2026-11-25 (after 5.1)

## 10.1 A token that cannot be saved no longer signs the driver out

- Both tokens are one SecureStore entry (`zn.tokens`). The two old entries are still read, and deleted at the next save or sign-out, so nobody is signed out by the update.
- Login still needs a successful save. After a refresh the state changes once the save succeeded; if the keystore refuses, the session goes on from memory, the save is tried again at once and then before each request, and the next refresh uses the new token.
- A sign-out during a refresh or a slow save wins: nothing comes back (writes run one at a time).
- **Not solved on the phone:** the app killed before a save succeeds, and a refresh whose answer is lost in the network. Accepted as RR-1 to RR-4 and built in the backend on 2026-11-25 (mobile sessions, 2 hours; no change in this app). Merged in the backend and on its development database 2026-11-26. State: backend `docs/project/bus-tracking/refresh-rotation-recovery-proposal.md`.

## 10.2 The driver profile decides the shell, not the key

| Condition | Result |
|---|---|
| Key, licence and a driver profile | Driver app (with a teacher or guardian shell too: the switcher) |
| Key, no driver profile | Other shells if any, otherwise "Use the web app" |
| No licence, no key, or a platform admin | The profile is not even asked for |
| Profile cannot be read (offline, 5xx) | A driver keeps the driver shell; other shells open as usual; with no other shell: the error screen with Retry |
| Profile taken away while in the driver shell | Back to the resolution, then as above |

`getDriverMe` answers null without a profile; it is read once when the app opens a school and cached for 5 minutes. A school
administrator no longer sees a driver shell.

## 10.3 Trips around midnight (backend)

`GET /portal/driver/trips` without a date also lists a scheduled trip of any day whose start window is open now (planned start minus 60
minutes, until the planned end): the rule of Start itself. The vehicles of such trips may also open working hours.

## 10.4 Step 5.2 as built

- `expo-location` and `expo-task-manager` ~57.0.24 (approved 2026-11-23). Root `index.ts` is the entry; the location task is imported there in 5.3.
- `app.config.ts`: the location plugin (foreground service) and `POST_NOTIFICATIONS`. Read from the generated Android manifest: fine and coarse location, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`; **no `ACCESS_BACKGROUND_LOCATION`**. iOS: `expo-task-manager` adds the `fetch` background mode; nothing else.
- `expo-doctor`: two checks fail, six Expo packages are one patch behind (expo, expo-constants, expo-dev-client, expo-linking, expo-router, expo-sharing). They were behind before; not upgraded here. The other failing check was not read.
- **The current development build cannot load this code** once the task is imported: a new EAS build is needed before 5.3 runs on a phone.

Checks: 106 suites, 937 tests (the new ones written by Haiku, reviewed, the full suite re-run by the main session); 32 mutations, all caught (three survived first and got tests); typecheck clean; lint 0 errors and the 3 old warnings; the Android bundle exports.

Protected documents changed on the owner's word (2026-11-25): `.claude/rules/security.md` §1 and §2, `AUTH_AND_SESSION.md` §5,
`ARCHITECTURE.md` §3.

# 11. Step 5.3 as built (2026-11-25)

`src/features/driver/gps/`; nothing on a screen yet (5.4).

| File | What it does |
|---|---|
| `record.ts` | The session this phone captures for (on disk, `zn-tracking`) and the numbers for the screens: last fix, last upload, waiting, dropped, problem, "elsewhere" (`useTracking`) |
| `queue.ts` | One key per point; 2,000 points or 6 h, the oldest dropped and counted; a wipe waits for the writes before it |
| `uploader.ts` | §4.4 rules: oldest first, 100 a request, one session and only the selected school; 5 s doubling to 2 min |
| `task.ts` | Thins the fixes (moved far enough, or 30 s), stops at the session's end even offline, restores the session in a headless start. Imported by `index.ts` |
| `controller.ts` | `startTracking`, `stopTracking`, `takeOver`, `followMe`, `leaveTracking`, `locationProblem` |
| `useFollowTracking.ts` | Asks `me` when the driver shell opens and when the app comes back (at most once a minute) |

Choices that the plan did not spell out:
- **A phone resumes by itself only a session it knows** (same session, or the same trip when an administrator switched tracking on again). Another open session of the driver is shown as "elsewhere": `takeOver` is for a button in 5.4. Without this, two phones of one driver would both send positions.
- Every answer of `me` is followed, also a pull-to-refresh, except one asked for before the last start or stop.
- An error answer **without an error code** is not the API's (a Wi-Fi login page, a proxy): the points are kept. With a code, 4xx drops the batch, 401 and 403 wait until the app is opened.
- `killServiceOnDestroy`: swiping the app away ends the notification and the capture (decision 3).
- Sign-out wipes the queue and the record; a forced sign-out keeps the queue, and the same driver's next sign-in sends it.
- The count of dropped points is kept in memory only. (Changed 2026-12-03: kept with the record, §12.2.)
- `createOrder` (`src/lib/inOrder.ts`) was taken out of `tokenStore`, which uses it too.

For 5.4: ask for the location and notification permissions, the disclosure, the sign-out and school-switch block (P5-5), the sign-out confirm that names
the unsent points, and the texts for each `TrackingProblem`.

Checks: 115 suites, 1058 tests (121 new, written by Haiku, reviewed, the full suite re-run by the main session); 98 mutations: 88 caught at first, 2 were dead code (removed), 8 got tests and are caught; typecheck clean; lint 0 errors and the 3 old warnings; the Android bundle exports. **Not run on a phone.** To watch there: Android 9 and older have no separate background permission, so a swiped-away app may still be handed a few
positions an hour without a notification until it is opened again.

**This code cannot start in the current development build** (it has no location module): make the new EAS build first.

# 12. Step 5.4 as built (2026-12-02)

Started by an earlier session on 2026-11-26 and left uncommitted. Nobody recorded its owner, and no live session was that old, so the owner had this session adopt it on 2026-12-02 (`MOBILE_REMAINING_WORK_PLAN.md`).

| Item | Built |
|---|---|
| Trips tab | Today's trips plus a running trip of an earlier day (BT1), a running trip first; the tracking banner; the date gate |
| `app/driver/trip/[id]` | Route, vehicle, times, status; Start and Complete (both confirm); while this phone sends: last fix, last upload, waiting, lost; stops with planned and reached times |
| `app/driver/working-hours` | A tab only while the school allows the mode (or one is open); vehicle choice, the time limit, Start, End (confirms) |
| Disclosure | An `Alert` before the first start of each signed-in person (key `zn-tracking-disclosure`, wiped at sign-out): what is sent, who sees it, how it stops |
| Permissions | Location (foreground), and `POST_NOTIFICATIONS` on Android 13 and later; asked, not required: a refusal shows on the banner |
| Banner | Sending; each `TrackingProblem` in words, with "Open settings" where the fix is there; open on another phone with "Continue on this phone"; trip running but not tracked |
| Leaving (§4.5) | Profile: sign-out and school switch refused while tracking; sign-out names the unsent positions after one more try to send |

Fixed in review (2026-12-02):
- **5.4-B1** The `clock` warning flickered: every new fix cleared it, then the next upload set it again. Now a fix clears only location problems, and an accepted batch with no `future` refusal clears `clock`.
- **5.4-B2** The sign-out on the context screens (`resolve`, `school-unavailable`, `use-web`, `no-school`, `school-picker`) dropped unsent positions without asking. `useSignOut` now asks there too, but only when positions would be lost. It doesn't refuse while tracking there: the driver couldn't reach the trip to end it. Profile uses `unsentAfterLastTry` + `useSignOutNow`. The school switch on those screens is still allowed, and points of the old school stay queued and unsent (the uploader sends only the selected school's).
- A test leak in `WorkingHoursScreen.test.tsx` (a Start press not awaited) failed the next test when the whole file ran; one near-duplicate test was removed.

Checks: the 16 driver, sign-out and profile suites, 179 tests pass. Mutations by the main session: 7 of 7 caught (clock kept and cleared, the ask only with unsent points, no flush with nothing waiting, both refusals). Tests written by Haiku and reviewed. Not on a phone.

Known, not changed: the disclosure says parents see the bus, but the guardian live bus is Transport Phase 6. Check its text before any release (and against Play's prominent-disclosure rules). The count of lost points still lives in memory only (changed 2026-12-03, §12.2).

## 12.1 Design pass (A5, 2026-12-03)

The `impeccable` critique (2026-12-02: detector clean, review about 26/40) found five issues. The owner accepted 1 to 4. Moving the name card (5) was not chosen.

| # | Change |
|---|---|
| 1 | Tracking on is a green `success` banner with a dot, readable at a glance (new `Banner` tone) |
| 2 | Start and Complete (trip) and Start and End (working hours) are `Button size="large"`: 64pt high, 19pt text |
| 3 | The running trip card on Trips has a green tint and the title "Running now", with no status badge; a large Complete button sits under it |
| 4 | Problems get a button: `services-off` shows "Switch location on" (Android's own dialog through `enableNetworkProviderAsync`; on iOS only the app's settings can open), `failed` shows "Try again" (refetches `me`, which restarts the updates through `followMe`). The `failed` text no longer asks the driver to pull down |

Not on a phone.

## 12.2 Owner follow-ups (2026-12-03)

| # | Change |
|---|---|
| 1 | **iPhone, location switched off.** iOS lets an app open only its own settings page, never Location Services (a platform limit, not a fault of the app). On iOS the `services-off` banner says the way there ("Press Open settings, go back to the first page of Settings, then Privacy & Security → Location Services") and the button reads "Open settings"; it still asks `me` again afterwards. Android is unchanged |
| 2 | **The lost count survives a restart.** It is kept on the tracking record (`zn-tracking`, field `dropped`), read back with it, and saved with every count. The same session goes on counting; a new session starts at 0; stopping (completed, ended, closed on the server) sets it to 0; a sign-out by the person removes the record. `countDropped` moved from `queue.ts` to `record.ts` |

Tests (Haiku): 4 expectations updated, 7 tests added; 6 of 6 mutations caught; full suite 127 suites / 1169 tests, typecheck clean, lint 0 errors. Not on a phone; no iPhone build exists.

# 13. Step 5.5: contract over HTTP (2026-12-02)

Against `zn-mobile-test-api` (image `mobile-test-20261125c`, `zn_school_mobile_test`), school "portal-teacher school". Scripts in the session scratchpad, not in the repo. Tokens, e-mails and licence fields were redacted.

| Call | Who | Answer |
|---|---|---|
| `GET /portal/driver/me` | driver 1, driver 2 | 200; `today`, `modes`, `gps`, `workingHoursMaxMinutes`, `vehicles`, `openSession` as typed (plus `licenceNo`/`licenceExpiry`, which the app drops) |
| `GET /portal/driver/me` | no profile / no key | 403 `TRANSPORT_NOT_A_DRIVER` / 403 `HTTP_FORBIDDEN` |
| `GET /portal/driver/trips` | both drivers | 200, `DriverTrip[]` as typed |
| `POST …/trips/:id/start` | driver 2, twice | 200 both times, same trip `in_progress` and session (a repeat is safe) |
| `POST /portal/driver/locations` | good point | 200 `{ accepted: 1, duplicates: 0, rejected: [], sessionOpen: true }` |
| same point again | | 200 `duplicates: 1` |
| point 10 min ahead | | `rejected: [{ reason: 'future' }]` (the reason `clock` reads) |
| point from before the session | | `rejected: [{ reason: 'before_session' }]` (dropped with its batch, as built) |
| `POST …/sessions/:id/resume` | driver 2 | 200, the session with the new `deviceLabel` |
| `POST …/trips/:id/complete` | driver 2 | 200 `completed` |
| locations after the end | | 200 `sessionOpen: false` (the phone stops) |
| `POST /portal/driver/sessions` (working hours) | driver 1 | **201**, the session; `me.openSession.lastCapturedAt` set after a point |
| `POST …/sessions/:id/end`, twice | driver 1 | 200 both times |
| start an unknown trip | | 404 `HTTP_NOT_FOUND` |

All eight calls of `src/api/driver.ts` answer as typed; no change is needed. Side effect: driver two's all-day trip of 2026-12-02 is now completed (see the run sheet).

5.6: `docs/project/implementation-plan/driver-phone-run-sheet.md`, not run yet.
