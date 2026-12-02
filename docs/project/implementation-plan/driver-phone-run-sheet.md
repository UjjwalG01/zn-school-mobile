# Bus driver app: phone run sheet (Transport 5.6)

**Status: not run on a phone.** The owner runs this on a physical Android phone. Nothing here has been run on a device yet. The
driver code (5.1 to 5.4) is unit-tested only. Its server contract was checked over HTTP on 2026-12-02 (`TRANSPORT_DRIVER_PLAN.md` §13).

## Before you start

- **Build:** the new EAS development build (profile `development`, Android), made after 2026-12-02. An older build has no location
  module, and the app fails when tracking starts. Start the dev server with `EXPO_PUBLIC_API_URL=http://192.168.1.65:3411`.
- **Stack:** container `zn-mobile-test-api` (database `zn_school_mobile_test`). After a Docker Desktop restart it needs
  `docker start zn-mobile-test-api`. Check `http://192.168.1.65:3411/health` from the phone's browser.
- **Accounts** (password as in `TEACHER_APP_PLAN.md` §6.2): `phone.driver@` (driver only; trips at 05:00, 12:00 and 17:00),
  `phone.driver2@` (teacher and driver; an all-day trip, 05:00 to 23:30), `phone.notdriver@`, `phone.default@`. Trips run to
  2026-12-08. **Today's (2026-12-02) all-day trip of driver two was used by the contract check and is completed**: use another day,
  or driver one's trips.
- **Web side:** an administrator on the web app (Operations → Transport) to watch the live map and to end or reopen tracking.
- **Stop coordinates** are placeholders (27.700 to 27.718, 85.300). Move them near where you'll drive before testing arrivals.

Record each step as Pass, Fail or Not tested, with the phone model, the Android version and the time. Add a screenshot for any Fail.

## Steps

| # | Step | Expected |
|---|------|----------|
| 1 | Sign in as `phone.driver@` | Driver shell: Trips, Working hours, Profile. No teacher or guardian tabs, no bell |
| 2 | Sign in as `phone.notdriver@`, then `phone.default@` | "Use the web app" for the first; teacher only (no driver shell) for the second |
| 3 | `phone.driver2@`: the shell switcher | Teacher ↔ driver both ways; nothing from the other shell shows |
| 4 | Trips: today's list; a trip outside its window | List shows route, times and vehicle; the trip screen says "Can be started from …" |
| 5 | First Start on this sign-in | Confirm, then the disclosure (what is sent, who sees it, how it stops), then the location and notification permission prompts |
| 6 | Allow both; the trip starts | Banner "The position of the bus is being sent"; the Android tracking notification shows; the web live map shows the bus within a minute |
| 7 | Trip screen while running | Last position and last sent update; "Waiting to be sent" stays near 0 online |
| 8 | Screen off, 20 minutes, phone in a pocket while moving | The web map keeps moving; nothing is waiting afterwards |
| 9 | Standing still, 10 minutes | The web doesn't show the bus as offline (a heartbeat every 30 s) |
| 10 | Airplane mode, 15 minutes while moving, then back online | "Waiting to be sent" grows, then drains to 0; the web track fills the gap |
| 11 | Profile → Sign out while tracking | Refused: "Complete the trip or end working hours first" |
| 12 | Profile → Switch school while tracking (an account with two schools only) | Refused with the same message |
| 13 | Withdraw the location permission in the settings during a trip | Warning banner and "Open settings"; giving it back clears the warning |
| 14 | Switch location services off, then on | "Location is switched off" warning, then back to normal |
| 15 | Set the phone's time 10 minutes ahead (automatic time off) | Warning "This phone's time is wrong" **stays on** (doesn't flicker) until the time is set right and the next batch is accepted (fix 5.4-B1) |
| 16 | Swipe the app away during a trip | The notification goes and capture stops. Reopening the app resumes tracking for the same trip |
| 17 | Restart the phone during a trip, open the app | Tracking resumes from the open session |
| 18 | A trip longer than 15 minutes (token refresh) | No sign-out, no gap in the web track |
| 19 | Web: an administrator ends tracking for the trip | The phone stops within a minute; the banner says the trip runs but isn't tracked: "ask your school office" |
| 20 | Web: the administrator switches tracking on again | The phone resumes after opening the app or pulling to refresh |
| 21 | Sign in as the same driver on a second phone while the first tracks | The second shows "open on another phone" with "Continue on this phone"; pressing it moves tracking there, and the first stops |
| 22 | Complete the trip | Confirm; tracking stops; the notification goes; the trip shows Completed |
| 23 | Working hours: choose a vehicle, start, then end | The same banner and notification; End asks first and stops tracking |
| 24 | Airplane mode with points waiting, end the trip on the web, then sign out from Profile | Sign-out names the unsent positions and asks; Cancel keeps them |
| 25 | Profile taken away on the web while tracking, then sign out from the "Use the web app" screen | It asks first when positions are unsent (fix 5.4-B2); nothing is dropped unseen |
| 26 | Nepali (Profile) on every driver screen | Labels translate (provisional strings); nothing is clipped |
| 27 | A battery-saver phone (Xiaomi, Oppo, Vivo, if available), 30 minutes, screen off | Note whether the OS kills the service. If it does, the reopen in step 16 must still recover |
| 28 | Design (A5): a trip running, look at Trips from arm's length | The banner is green with a dot; the running trip is tinted green, titled "Running now", with a large Complete button under it |
| 29 | Switch location off in quick settings while tracking, then press "Switch location on" | Android's own dialog opens; after OK the banner goes back to green within about 30 s |
| 30 | Complete from the Trips tab (not the trip screen) | Asks first; tracking stops; the card shows Completed |
| 31 | During step 10 (airplane mode) with "Not sent (lost)" above 0: swipe the app away and reopen it | The same lost count shows again; after Complete and a new trip it is gone |

## Results

| Date | Phone / Android | Build | Steps passed | Failed (with notes) |
|------|-----------------|-------|--------------|---------------------|
| | | | | |
