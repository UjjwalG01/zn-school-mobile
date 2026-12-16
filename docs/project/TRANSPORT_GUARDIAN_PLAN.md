# Transport Phase 6: Guardian bus view and push (mobile part)

Status: **6b committed 2026-12-03 (`5de92fa`), 6c committed 2026-12-03; neither run on a phone**. 6c: `src/features/guardian/bus/` (card on the child profile, map screen `/guardian/bus/[studentId]`, Leaflet from `scripts/gen-leaflet.mjs`; a transport push tap now opens the bus screen; trip labels moved to `src/features/transport/tripLabels.ts` for shell isolation). 6c tests by Haiku, full suite 133/1228 green; mutations caught: poll stop, weak = stale, card visibility. 6b (`src/features/push/`, `src/api/devices.ts`, sign-out removes the
token, Profile line when notifications are off; Expo Go skips registration, push needs the EAS build). The push now carries
`tenantId` (backend 6b): a tap from another of the person's schools switches to it first. Unit tests by Haiku, full suite 129/1201 green; mutations caught: tap rule, sign-out unregister. (6c was
built and committed later the same day, see the status line above.) Guardian test login on the phone stack: see `TRANSPORT_DRIVER_PLAN.md` §9.

**Follow-up fixes (2026-12-03), built, uncommitted, not run on a phone:** A dead-session sign-out releases the push token
(`POST /portal/devices/release`), B a child's transport push moves a teacher+guardian to the guardian shell, C (backend) a late
`scheduled` trip still startable follows a schedule direction change, E the bus card refreshes when the live trip changes, F the bus
screens show times in the school's time zone. D (OSM tiles on real devices) waits for the phone run. Tests by Haiku: mobile full
suite 133/1235 green, 7/7 mutations caught; backend e2e communication 53/53, transport-trips 72/72. Details:
`HANDOVER_TRANSPORT_PHASE6_FIXES.md`.
The backend half of this phase is planned in the backend repo's `docs/project/bus-tracking/transport-phase6-guardian-plan.md`.

## 6b. Push registration (all shells)

- Package: `expo-notifications` (approved 2026-12-03), installed with `npx expo install`. Native module: new EAS dev build;
  the owner adds the FCM v1 key to EAS before the build.
- After login and on app start with a session: ask permission once (Android 13+), get the Expo push token with the
  `projectId` from `app.config.ts`, `POST /portal/devices`. Sign-out calls `DELETE /portal/devices` before tokens are
  cleared; a failure there does not block sign-out.
- Tap handling (G6-4): `data.type` starting `transport_` with a `referenceId` that is one of the current school's
  children opens that child's bus screen; anything else opens the inbox. Cold start uses the last notification response.
- Denied permission: no error, inbox still works; a line in Profile says notifications are off.

## 6c. Guardian bus card and map

- Child screen: a bus card (route, the child's stop, today's trips with status) from
  `GET /portal/guardian/transport/students/:id`. Hidden when the school has no transport or the child no assignment.
- Bus screen: `react-native-webview` (approved) with a local HTML page; Leaflet js/css bundled as assets (G6-3), tiles
  from the same OSM origin the web app uses. Polls `/live` every 10 s while focused, stops when blurred or backgrounded.
- States: not on a trip, waiting for first position, live, stale (the server's `tracking` is `weak`), offline (`offline`).
- Stops in the trip's direction order (ADR-0105). i18n en/ne for every string.

## Tests

Unit (Haiku): token register/unregister, tap routing incl. a child of another school, poll start/stop on focus,
the four states. Mutation check on tap routing and poll stop. Typecheck, lint. Not run on a phone until the owner does.

## Docs

`API_CONTRACT.md` guardian transport rows, `project-status.md`, run sheet steps for the guardian (owner's phone).
