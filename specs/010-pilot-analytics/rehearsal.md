# Pilot rehearsal (AC-010-04)

Use synthetic data and an owner-approved environment. Record the source SHA, deploy digest, date, fixture and traffic mix, commands, observed results, and any shortfall. Leave pilot sign-off pending until measured.

| Exercise | Pass criteria | Evidence to record |
| --- | --- | --- |
| Synthetic load | Sustain 200 attendees at one event and 500 concurrent sessions across events. Exercise bursts of check-ins, simultaneous accepts, and mobile reconnects. | Peak active sessions, error rates, p95 read latency below 500 ms, p95 write latency below 1 s excluding external services, connected updates within 3 s, matching queue processing within 10 s under normal capacity. |
| Database recovery | Restore to an isolated database, verify known pre-failure writes, rehearse API and worker cutover and compatible application rollback. | Latest recovered write within 15 minutes of simulated failure, healthy cutover within four hours, readiness, worker heartbeat and outbox reconciliation. |
| Security | Replay the approved identity, event isolation and moderation checks using synthetic accounts. | Guest and cross-tenant summary denials, revoked access, staff access changes, CSRF checks, and aggregate-only responses. |

Local integration and browser results cover the summary and access checks. Full hosted load, recovery and security evidence are pending.

## Local verification

`pnpm build`, `pnpm typecheck`, `pnpm lint`, `git diff --check`, and `pnpm test:local` passed. Integration covered owner and assigned staff reads, denial for guests and unauthorized organizers, zero totals, and distinct confirmation, arrival, completion, and feedback counts. Chromium verified the displayed feedback denominators. An initial integration run expected three check-ins in a five-check-in fixture. The corrected fixture assertions passed on rerun.

The AC-010-02 follow-up passed in the focused integration suite. A pending join produced six recorded join sessions and five check-ins. An activity that reached arrival quorum and was later abandoned still counted as confirmed and arrived, with zero completions. Lint and diff checks passed.

The revoked check-ins count passed local build, type checks, lint, and all 18 tests in `node --env-file=.env.example --import tsx --test test/integration/demo.test.ts`. The revocation fixture verified two unique check-ins, one revoked check-in, and one current check-in.

The ANA-01 summary refresh follow-up passed `pnpm build`, `pnpm lint`, `pnpm typecheck`, `git diff --check`, and `pnpm test:local` on Node 25.8.1. The local suite required localhost access after the sandbox blocked the health test servers from listening. For AC-010-02 and AC-010-03, Chromium verified that the summary loads on open and keeps the prior feedback counts visible during an automatic refresh, then reflects the second guest's submission. Hosted CI and staging browser verification for this change are pending review and deployment.

## Local load baseline (AC-010-04)

On November 30, 2026 ET, tested source commit `2a14688276d00ce366ef0eb72e00d4ded49ba320` with Node 25.8.1. `pnpm build` passed. The run used an ephemeral Node test harness based on the integration fixture, invoked with `node --env-file=.env.example --import tsx --test test/integration/.pilot-load-rehearsal.ts`. It used the loopback API and a disposable local Compose PostgreSQL database. The matching queue ran in the API process. This baseline has no hosted deploy digest.

The initial single-IP QR burst sent 500 previews in batches of 25. Of those, 60 returned HTTP 200 and 440 returned HTTP 429. All 60 admitted sessions checked in. The local preview limiter allows 60 attempts per source IP per minute, so the follow-up used batches of 20 with a 61-second pause after each 60 attempts. The limiter stayed enabled.

The paced run checked in 200, 150, and 150 guests across three events. It held 500 concurrent Socket.IO connections for the 60-second load window except for the intentional reconnect burst, with all 500 connected at the end. Each guest made a status request roughly every three seconds. Fifty clients disconnected and reconnected successfully with a 34 ms p95 handshake time.

| Operation | Successful requests | p95 |
| --- | ---: | ---: |
| QR join preview | 500 / 500 | 34 ms |
| Check-in | 500 / 500 | 35 ms |
| Guest status | 9,990 / 9,990 | 5 ms |
| Crew and Social Window setup | 70 / 70 | 50 ms |
| Matching status | 812 / 812 | 5 ms |
| Simultaneous accepts | 8 / 8 | 72 ms |
| Confirmation status | 8 / 8 | 27 ms |

The matching burst used ten two-person crews at the 200-guest event. Two crews observed an offer within the ten-second target. Four observed offers within the 20-second observation window, at 4.9, 9.0, 12.8, and 16.9 seconds. Six had no offer observed before their observation windows ended. The matching worker reported zero errors. All eight clients from the four offered crews accepted concurrently and observed confirmation within 101 ms of the accept burst starting. This is a local API observation with simulated clients. Mobile browser state delivery, hosted network latency, and hosted load at these volumes still need verification.

The harness exited successfully and disposed of the fixture. The exit status indicates that the measurements ran successfully. The matching latency result misses the pilot target. Hosted load remains pending on a verified staged build with managed tester sessions. Recovery and hosted security were outside this run.

## Matching throughput rerun (AC-010-04)

The original worker created at most one offer per event job. The four-second sweep had to schedule more event jobs to serve the remaining crews. The worker now processes up to 16 offers per job using a separate transaction and eligibility check for each offer.

On December 1, 2026 ET, reran the same harness with the local fix, joining in paced bursts and sustaining 500 connections for 60 seconds apart from the deliberate reconnect burst. The three events reached 200, 150, and 150 check-ins. All ten crews observed offers in 4.91–5.13 seconds, compared with two of ten within ten seconds before the fix. All 20 simultaneous accepts succeeded and all 20 guests observed confirmation within 367 ms of the burst starting. All 50 reconnects succeeded. The queue reported zero errors. Guest status reads took 10 ms p95, check-in writes took 36 ms p95, and simultaneous accepts took 274 ms p95.

The isolated ten-crew regression reproduced the delay before the fix with three offers in ten seconds. After the fix, the full `pnpm test:local` suite passed with the new regression, as did `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `git diff --check`. Hosted staging and mobile delivery remain unverified.

The AC-010-05 organizer diagnostics follow-up passed `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test:integration` (36 tests), and `git diff --check`. The disposable PostgreSQL test verified read permissions and all four count buckets. The focused organizer Playwright walkthrough verified the on-demand check at desktop and mobile widths. Hosted staging verification is pending deployment.

The PR review follow-up restored the AC-010-04 zero-offer starting condition. The focused regression (`node --env-file=.env.example --import tsx --test --test-name-pattern='offers to ten' test/integration/demo.test.ts`) passed with the queue creating all ten offers within the deadline. The focused desktop and mobile check (`pnpm exec playwright test --config playwright.demo.config.ts -g 'Organizer views keep event controls'`) passed with the exact empty-state message and a snapshot time. Lint, typecheck, build, and diff checks passed. Hosted staging verification remains pending.

## Hosted 128-guest failure investigation (AC-010-04)

The paced hosted rehearsal reached 128 unique check-ins and 128 WebSocket connections. Under the subsequent guest-status burst, 87 of 128 status requests returned HTTP 500 and six of 48 crew-setup requests returned HTTP 500 or 503. The harness stopped during crew setup, so the hosted ten-second offer target was unmeasured.

Render correlated request `00e17cfc-4ba9-4102-99e4-e2603eab71e3` with the staging error burst at 04:58:32 UTC on December 2. The historical logs recorded request IDs without database error classifications. Thirty-second service metrics showed CPU and memory below their limits. These samples cannot exclude a shorter burst. The diagnostic change adds request IDs, allowlisted failure classes, database codes, and application pool counts to the relevant failure logs.

On the disposable local database, `node --env-file=.env.example --import tsx --test test/integration/.staging-pressure-128.ts` passed with the temporary rehearsal harness. All 128 check-ins and 2,560 status reads succeeded, and all ten crews observed an offer in 4.83–5.06 seconds. The local fixture omits managed staging tester authentication and hosted network latency. A hosted run with the new logging remains pending.

## Same-event database pool contention (AC-010-04)

On December 4, 2026 ET, staging build `7e752fb` reached 119 of 128 check-ins. Four join previews returned HTTP 500 and five check-ins returned HTTP 503. Render classified all nine as pool acquisition timeouts. At the first timeout, all four application connections were active with 16 pool waiters. The run stopped before matching.

The local regression holds an event row lock while eight join previews arrive. Before the change, the requests occupied all four connections. With same-event guest transactions queued before checkout, one connection is occupied and all eight previews complete when the lock is released. PostgreSQL still serializes changes across API instances, organizer actions, and the worker. The existing last-seat and concurrent pause and rotation checks passed. No database migration is required.

`pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check`, and `pnpm test:integration` passed (37 tests). The integration suite initially failed against the freshly bootstrapped database before running the existing migrations. The full suite passed after `pnpm db:migrate` on the disposable fixture. Hosted verification requires a new staging deploy.

The patched local API also passed `node --env-file=.env.example --import tsx --test /tmp/catalyst-dec4-pool-load.ts` using the temporary 128-guest harness. All 128 check-ins and 2,560 guest-status reads succeeded. All ten crews saw an offer in 4.83–5.04 seconds, 20 accepts succeeded, and 128 sockets remained connected after 60 seconds. These are loopback results with disposable data.
