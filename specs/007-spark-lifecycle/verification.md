# Spec 007 verification record

The feature branch starts at staging commit `88d7b45`. The implementation was tested on Node.js 24.22.3 and pnpm 11.25.0 with synthetic disposable loopback databases. Docker Desktop was unavailable, so local checks used a temporary PostgreSQL 19.0 instance with the repository bootstrap. CI exercises the PostgreSQL 18.7 Compose configuration.

| Check | Observed result |
| --- | --- |
| `pnpm install --frozen-lockfile`, `docker compose config --quiet`, and `pnpm exec playwright install chromium` | Passed. |
| `pnpm lint`, `pnpm typecheck`, and `pnpm build` | Passed on the pinned Node version. |
| Fresh and pre-upgrade migrations | Fresh disposable fixtures migrated in the integration and browser suites. The pre-upgrade fixture seeded pending, confirmed, and expired offers, ran migration and replay, then preserved the legacy confirmed display and hold cleanup without inventing attendance data. |
| `pnpm test:local` | Passed. 23 unit and health tests, 35 integration tests, 9 browser tests, 1 provider test, and 3 release tests. |
| Foundation PR | Passed on initial PR commit `4917947`. The sweep follow-up requires a fresh check on PR #17. [Initial Foundation PR run](https://github.com/EvansAsuboahStetson/Catalyst/actions/runs/46229969925) |
| Hosted walkthrough | Pending availability of the reviewed candidate on staging. Follow the [staging walkthrough](plan.md#staging-walkthrough) with synthetic data. |

The local two-guest scenario exercised shared confirmation, arrival replay, completion while the event is paused, concurrent completion and a single completion outbox record, hold and reservation release, and the consumed crew version. It also exercised zero and one arrival, an arrival held behind the event lock, missing completion across a queue restart, participant withdrawal and block, organizer cancellation and audit replay, zone closure, and revocation. The browser suite exercised both guests completing the activity with reloads between handoffs. The separate no-show browser walkthrough and the full invalidation race matrix remain pending. See [AC-007-01 through AC-007-09](acceptance.md).

The sweep follow-up added a regression for an active offer with a future deadline and no candidate crew. It failed against the original cleanup hint, then passed after the deadline predicates were restored. The guest read still reconciled the separately seeded block, and the worker restart case still released an overdue activity.
