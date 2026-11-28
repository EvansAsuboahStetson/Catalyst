# Spec 006 local verification

Base commit: d610f9e (staging crew consent).

- `node node_modules/vitest/vitest.mjs run test/unit` passed 19 tests. The matching suite covers the exact timing boundary, overlapping reservations, and back-to-back reservations. It first failed because the matching module did not exist.
- `node node_modules/eslint/bin/eslint.js apps/api/src/check-in/matching-timing.ts test/unit/matching-timing.test.ts` passed.
- `docker compose up -d --wait postgres` reported the local fixture healthy.
- `node --env-file=.env.example node_modules/prisma/build/index.js generate --config packages/database/prisma.config.ts` generated Prisma 7.10.1.
- `node --env-file=.env.example --import tsx --test test/provider/queue.test.ts` passed with loopback access. The proof covers transaction rollback, interrupted relay, and idempotent effects with repeat delivery.
- The normal pnpm wrapper refused the temporary checkout's symlinked dependency directory. The direct commands above exercised its underlying checks without changing repository package configuration.

The policy functions currently have unit coverage. Transactional matching, queue integration, guest UI, full acceptance checks, and a staging walkthrough are pending. Staging currently stores accessibility notes as text. A match requires a positive route compatibility signal and an authoritative block-pair check.

The founder approved pg-boss on the existing PostgreSQL database on 2026-11-28. The timing and capacity policy was moved into the managed worktree at d610f9e. The focused Vitest suite passed both tests in that worktree.
The full Vitest rerun in the managed worktree stopped at module resolution for pg and jose. The isolated checkout run above remains the full unit result for the transferred code.

## Offer storage

The AC-006-02 PostgreSQL test first failed with 42P01 because the matching hold table did not exist. After adding the migration, the following passed in the disposable checkout against local PostgreSQL.

- `node --env-file=.env.example --import tsx packages/database/src/migrate.ts`
- `node --env-file=.env.example --import tsx --test test/integration/matching-database.test.ts` (one test)
- `node --env-file=.env.example node_modules/prisma/build/index.js validate --config packages/database/prisma.config.ts`

The database key check covers the one-hold-per-attendee invariant. Full migration replay from an empty database, concurrency and capacity races, outbox processing, guest responses, and staging checks remain pending.

## Offer creation

AC-006-02 now exercises two concurrent creation attempts for the same checked-in crew and a one-seat candidate. The committed offer has two holds, a two-seat reservation, and one outbox record.

- `node node_modules/typescript/bin/tsc -p tsconfig.server.json` passed.
- `node node_modules/eslint/bin/eslint.js apps/api/src/check-in/matching-offers.ts test/integration/demo.test.ts` passed.
- `node --env-file=.env.example node_modules/prisma/build/index.js validate --config packages/database/prisma.config.ts` passed.
- `node --env-file=.env.example --import tsx --test test/integration/demo.test.ts` passed 15 tests on a disposable database, including migration and the concurrent offer check. The successful run used port 3043 in the temporary checkout after the initial run stalled on a nested test attached to the wrong test context. The worktree keeps the standard port.

The creation function takes a candidate selector that runs under the event lock. The test supplies a synthetic selector. Production candidate selection, offer responses, queue delivery, and the guest walkthrough still need implementation and verification.

## Eligibility inputs

Server-side roster reads require a live event, a locked crew of exactly two, individual consent, checked-in attendance, active guest sessions, and Social Windows that cover the planned finish. Zone reads check approval, operating hours, group size, seat count, activity enablement, and required resources. The disposable database integration suite passed all 15 tests, including the exact roster timing boundary, consent withdrawal, and zone closure. Server compilation and scoped ESLint passed. Commands are the same as in Offer creation.

These checks are inputs to candidate selection. A structured accessible-route confirmation and an authoritative block-pair source are still required before connecting these reads to automatic offer creation.

## Route confirmation and block checks

The disposable PostgreSQL demo suite passed all 15 tests. It verifies that the organizer API persists route confirmation, that an unconfirmed or closed zone is excluded, and that a stored block excludes the crew. Server compilation, web typecheck, Prisma validation, scoped ESLint, and `git diff --check` passed. The first web typecheck lacked workspace React dependencies and passed after linking the existing local web dependencies in the disposable checkout.

Block records are currently read by the eligibility query and seeded by test fixtures. Guest or staff block entry, automatic candidate selection, offer responses, pg-boss delivery, and staging verification remain pending.

## Database-backed candidate selection and expiry

The matcher reads the live event, roster, block records, eligible zones, reservations, holds, and retry deadlines under the event lock. This slice uses stable ID ordering and the five-minute Conversation starter. Each invocation creates at most one offer. It first expires overdue pending offers and releases their holds and reservations in the same transaction, with one outbox record per expired offer.

Server compilation, scoped ESLint, and the disposable PostgreSQL demo suite passed using the commands in Offer creation. All 15 tests passed, including the real crew and zone path, reversed block direction, one-seat exclusion, concurrent invocation, and expiry cleanup followed by a replacement. The fixture backdated the first offer to test expiry. API responses, pg-boss triggers and recovery sweeps, and staging verification remain pending.

## Guest response flow and queue

The local acceptance run covered MAT-01, MAT-02, and AC-006-01 through AC-006-05. The PostgreSQL suite exercised independent acceptance, idempotent replay, CSRF and guest scope, late acceptance rejection, decline release and cooldown, expiry release, and pending cancellation on event pause. It started the pg-boss consumer after committing outbox records and verified the resulting offer. The browser walkthrough confirmed the same offer from two independent guest sessions and checked the meeting directions.

The queue uses the existing database and runs in the local demo and staging API process. A four-second sweep discovers eligibility and unpublished outbox records, with event-key job coalescing. Staging requires the migrations before the app starts. The guest screen polls while visible. Existing zones need organizer route confirmation, which is set in draft activity-zone setup. Block enforcement consumes private database records. Guest-facing block entry belongs to the safety flow.

Commands run in a disposable checkout using the existing dependencies and local PostgreSQL:

- Server compilation, web production build, web typecheck, and ESLint passed.
- Vitest passed 19 tests and Jest passed 2 tests.
- The local Prisma migration command passed. The integration and demo browser fixtures also replayed the migrations in disposable databases.
- `node --env-file=.env.example --import tsx --test test/integration/*.test.ts` passed 30 tests.
- Both Playwright suites passed, 4 tests total, with temporary Chromium. The demo suite exercised the two-guest offer UI.
- Prisma generation, the pg-boss provider proof, and all 3 release tests passed.

Hosted staging deployment and the manual staging walkthrough are pending review and merge.
