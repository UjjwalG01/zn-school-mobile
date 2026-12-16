# ZN School Mobile

The mobile companion app of the **ZN School Operations Platform**, shown to users as **Shaurya**: one app for
**teachers**, **guardians** and **bus drivers**, running against the same NestJS API and PostgreSQL database as the
web platform.

## Status

Teacher, guardian and driver screens are built and unit-tested; login takes a phone number or an email.
Not yet checked on a phone. The current state is in `docs/project/project-status.md`, the phased plan in
`docs/project/roadmap.md`.

---

## What it does

| Audience | v1 (see roadmap M2/M3)                                                                                                                 | Later                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Teacher  | My classes/subjects, section attendance, own "Mark Present", marks entry for exams open to entry, exam routine                         | Classroom, homework/assignments, lesson planning, question capture by scan |
| Guardian | Linked children, profile, attendance history, fee position, invoices, payments + receipts, published results + marksheet, exam routine, notices, inbox, the child's bus | Class timetable                                                            |
| Driver   | Today's trips, start/complete a trip, working hours, sharing the bus location while driving                                           |                                                                            |

A user can be a teacher **and** a guardian, and can belong to several schools. The app shows the
shell that matches the roles the user holds in the selected school.

Access always requires: identity → authentication → active school membership → role → permission
(enforced by the backend, never by the app).

---

## Tech stack

| Concern        | Choice                                                                             |
| -------------- | ---------------------------------------------------------------------------------- |
| Runtime        | Expo SDK (managed workflow, **dev builds**, EAS Build/Update)                      |
| Language       | TypeScript (strict)                                                                |
| UI             | React Native + React 19 (matches web)                                              |
| Routing        | expo-router (file-based)                                                           |
| Server state   | TanStack Query + persisted cache (AsyncStorage persister)                          |
| Secure storage | expo-secure-store (tokens only)                                                    |
| Location       | expo-location + expo-task-manager (driver's bus location, foreground service)      |
| Push           | expo-notifications                                                                 |
| Maps           | react-native-webview + Leaflet (guardian bus map)                                  |
| Icons          | @expo/vector-icons (Ionicons only)                                                 |
| PDF            | download from reprint endpoints → expo-file-system → OS viewer / expo-sharing      |
| Dates          | `nepali-date-converter` (same library and rules as the backend/web)                |
| Toasts         | the app's own `ToastHost` (`src/lib/toast.ts`)                                     |
| Tests          | Jest + React Native Testing Library; Maestro for E2E flows                         |

Do not add a library outside this table without following `CLAUDE.md` → Dependency Discipline. Biometric unlock
(expo-local-authentication) and the activation QR scan (expo-camera) are not built and not installed.

---

## Setup

Prerequisites: Node ≥ 22, pnpm ≥ 10, Expo account (EAS), Android Studio and/or Xcode for dev
builds, a running backend API (see backend repo `README`).

```powershell
pnpm install
Copy-Item .env.example .env        # then edit EXPO_PUBLIC_API_URL
pnpm start                         # Metro + Expo dev client
pnpm android                       # or: pnpm ios
```

### Environment

| Variable              | Meaning                                                                               |
| --------------------- | ------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_API_URL` | Backend base URL, e.g. `http://192.168.1.10:3001` (a device cannot reach `localhost`) |
| `EXPO_PUBLIC_APP_ENV` | `development` \| `staging` \| `production`                                            |

`EXPO_PUBLIC_*` values are bundled into the app — **never put a secret in them**.

---

## Scripts

| Script                      | Does                    |
| --------------------------- | ----------------------- |
| `pnpm start`                | Expo dev server         |
| `pnpm android` / `pnpm ios` | Run dev build           |
| `pnpm lint`                 | ESLint                  |
| `pnpm typecheck`            | `tsc --noEmit`          |
| `pnpm test`                 | Jest                    |
| `pnpm verify`               | lint + typecheck + test |

---

## Folder structure

```text
app/                    expo-router routes
  (auth)/               activation, login
  (context)/            school picker, shell resolution
  teacher/              teacher shell (tabs; some tabs are nested stacks)
  guardian/             guardian shell: a stack over (tabs)/, detail screens pushed above the tab bar
  driver/               driver shell: a stack over (tabs)/, a trip pushed above the tab bar
src/
  api/                  the ONE api client + per-domain request functions
  auth/                 session store, refresh, secure storage
  features/             one folder per feature module (see docs/architecture/FEATURE_MODULES.md)
  components/           shared UI components
  lib/                  date, format, money, permissions helpers
  theme/                design tokens
docs/                   project documentation (this kit)
```

---

## Documentation

Start with `CLAUDE.md`, then `docs/project/project-status.md` and `docs/project/roadmap.md`. For
the next phase, use its prompt in `docs/project/PHASE_PROMPTS.md`.
