# Spec 004 verification

The feature checkout started from reviewed staging commit `57d71efa9ee79c7c207e156d89744c421a81b017`.

| Check | Command | Result |
| --- | --- | --- |
| AC-004-02 | `pnpm test:unit` | 16 Vitest and 2 Jest tests passed. The health tests required permission to bind loopback. The eligibility tests cover exact capacity and duration, approval, closure, suspension, resource requirements, and event overlap. |
| First implementation slice | `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` | Passed. |

## Organizer implementation

| Check | Command | Observed result |
| --- | --- | --- |
| AC-004-01–04 | `pnpm test:local` | Passed. 18 unit results, 25 integration results, four browser tests, one provider proof, and three release checks. Integration verified scoped zone and activity writes, rejection of incompatible publication, and staff closure and suspension. The browser walkthrough configured a zone and activity before checking in as a separate guest. |
| AC-004-05 | Previous staging revision's `pnpm db:migrate` and `pnpm test:integration`, followed by current `pnpm db:migrate` twice | Passed on disposable PostgreSQL on port 55439. The previous revision populated synthetic events. The additive migration and replay succeeded, and the current local suite passed with the migrated database. |
| Build | `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` | Passed. |

CI and hosted staging verification remain pending review and deployment of the feature branch.

## Review regression checks

AC-004-01, AC-004-03, and AC-004-04 regressions passed in `pnpm test:integration` (25 results). The checks cover a next-day move, closed-zone history, draft-only selection, staff resume, rejection of suspension for an unselected template, and the legacy Conversation starter flag. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm db:migrate`, and `pnpm test:local` passed on the disposable fixture. The final elapsed-time SQL was also checked by the integration rerun.

AC-004-01 follow-up verified that extending the start alone preserves both zone boundaries and moving the entire event still shifts open zones. `pnpm db:migrate` and `pnpm test:integration` passed on disposable PostgreSQL (25 integration results). `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `git diff --check` passed. The full browser suite was not repeated for this server-only scheduling change.

PR #6 Foundation checks reported a query timeout in fixture `CREATE DATABASE` before the hosted check-in assertions. The test-only administration pool now gives database creation and cleanup 30 seconds. The application query timeout is unchanged. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm db:migrate`, and all 25 `pnpm test:integration` results passed locally. GitHub CI and hosted staging verification are pending.
