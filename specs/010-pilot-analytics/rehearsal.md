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
