# Spec 006 verification

[PR #13](https://github.com/EvansAsuboahStetson/Catalyst/pull/13) targets `staging` from the crew-consent merge at `d610f9e`. The slice covers MAT-01, MAT-02, WIN-01, CREW-02, ACT-01, EVT-02, and the event-scoped block check in SAF-01.

| Check | Local evidence |
| --- | --- |
| AC-006-01 | The integration suite checks the exact timing boundary, scoped crew and block eligibility, published-zone route settings, live confirmation with edit permission, and preserving draft confirmation when omitted from an update. |
| AC-006-02 | Overlap and capacity unit tests cover back-to-back reservations and peak occupancy. PostgreSQL tests cover a one-seat zone, concurrent offer creation, and a matcher that skips a locked event row. |
| AC-006-03 | The integration suite checks independent acceptance, idempotent replay, guest scope, CSRF, and a late acceptance after expiry. The browser walkthrough confirms an offer with two independent guest sessions. |
| AC-006-04 | The integration suite checks decline and expiry cooldown, event and window pause, crew consent withdrawal, zone closure and attendance revocation before and after confirmation, and final acceptance racing a zone closure. It checks committed cancellation and released holds and seats. |
| AC-006-05 | The consumer restarts with an overdue held offer and unpublished outbox rows. The integration and provider suites cover durable queue delivery and idempotent state after repeat processing. |

## Local checks

The PR uses PostgreSQL 18.7, Prisma 7.10.1, and pg-boss 12.39.0. Checks used a disposable local database and Chromium. The TypeScript, Vite, ESLint, and test commands were invoked directly with the locked dependencies in a local verification checkout.

- Server TypeScript compilation, web typecheck and build, ESLint, and `git diff --check` passed.
- `node node_modules/vitest/vitest.mjs run test/unit` and `NODE_OPTIONS=--experimental-vm-modules node node_modules/jest/bin/jest.js --runInBand` passed 19 Vitest tests and 2 Jest tests.
- `node --env-file=.env.example --import tsx --test test/integration/*.test.ts` passed 30 tests. Fixtures replay Prisma migrations as the migrator and verify the consumer as the runtime API role.
- Both Playwright configurations in `test:e2e` passed all 4 tests. Prisma schema validation and client generation passed, along with 1 provider proof and all 3 release tests.

The [Foundation PR workflow](https://github.com/EvansAsuboahStetson/Catalyst/pull/13/checks) records hosted CI, including dependency audit, image build, and scans. The Render staging migration and the two-browser hosted walkthrough follow review and merge.

## Check-in spot and route setup

This follow-up covers MAT-01, ZON-01, and ACT-01 through AC-006-01–03 and AC-004-01–02. PostgreSQL integration verifies linked area eligibility, updates to the meeting point and schedule, and opt-out. The organizer browser walkthrough enters separate route answers, then enables the check-in spot and confirms a real two-guest offer there.

The underlying commands for `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test:local`, and `git diff --check` passed. Local test totals were 19 Vitest, 2 Jest, 31 integration, 7 Playwright, 1 provider proof, and 3 release tests. Prisma validation and generation passed, and the migration command succeeded twice on disposable PostgreSQL. GitHub CI and the hosted staging walkthrough follow the PR and deployment.

The PR #15 review regression (MAT-01 and AC-006-01) reproduced HTTP 201 for an opt-in without seating confirmation, then verified HTTP 422 after the fix. The open linked area records the confirmed opt-in. Server and web TypeScript, Vite build, ESLint, `git diff --check`, `node --env-file=.env.example --import tsx --test test/integration/*.test.ts` (32 tests), and `playwright test --config playwright.demo.config.ts` (5 tests) passed. Hosted CI and staging verification are pending on this revision.

The live route confirmation follow-up (MAT-01, AC-006-01) passed the server build and all 17 tests in `node --env-file=.env.example --import tsx --test test/integration/demo.test.ts`. The live endpoint regression checks that the response retains both route answers.

## Two-person Table trivia

AC-006-06 covers MAT-01, MAT-02, ACT-01, WIN-01, and CREW-02. The PostgreSQL fixture checks that a missing table or a 14-minute window produces no offer when Conversation starter is disabled. The timing unit test checks the exact 14½-minute boundary. The existing Table trivia catalog row, activity selections, and versioned offer records support this change without a schema migration.

The Chromium walkthrough left Conversation starter disabled, enabled only Table trivia, and checked in two independent guest sessions. Both received the trivia offer, accepted, arrived at the table, saw the shared prompt, and completed the activity. The organizer screen showed the missing-table setup issue before the table resource was added.

`pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check`, and `pnpm test:local` passed on Node 25.8.1 with disposable local PostgreSQL fixtures. The suite passed 21 Vitest, 2 Jest, 35 integration, 11 Playwright, 1 provider proof, and 3 release tests. The integration fixtures replayed the existing migrations. Hosted CI on the pinned Node version and the staging browser walkthrough are pending review and deployment.
