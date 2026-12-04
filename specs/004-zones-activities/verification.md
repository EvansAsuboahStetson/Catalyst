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

## Organizer readiness

| Requirements and acceptance | Observed result |
| --- | --- |
| ZON-01, ACT-01 · AC-004-01–03 | The organizer browser walkthrough verified event hours as the default, resource selections, explicit route confirmation, and activity fit feedback when a required resource is removed. |
| EVT-01, ZON-01, ACT-01 · AC-004-02–03 | The browser and database tests verified required publish blockers, shared validation with the publish endpoint, and optional matching readiness, including a zone whose hours start after the event begins. |
| EVT-02 · AC-003-03 | The browser crossed the scheduled end with the organizer page open. Both badges showed Check-in closed and the End event action remained available. |

In a disposable checkout with the installed dependencies, server and web TypeScript, Vite build, ESLint, and `git diff --check` passed. The underlying commands for `pnpm test:local` passed with 19 Vitest tests, 2 Jest tests, 30 integration tests, 5 Playwright tests, 1 PostgreSQL provider proof, and 3 release checks. The checks also ran the underlying commands for `pnpm lint`, `pnpm typecheck`, and `pnpm build`. The migration command succeeded twice on the local PostgreSQL fixture. CI and a hosted staging walkthrough require the PR and a staged deployment.

PR #14 review follow-up (ZON-01, EVT-01, EVT-02 and AC-004-01–02, AC-003-03) passed the underlying commands for `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm test:integration` (30 results), plus all three tests in `playwright test --config playwright.demo.config.ts` and `git diff --check`. The integration test extends a draft and checks that the whole-event area follows the new boundary while the custom area keeps its hours. Hosted staging verification follows deployment.

The follow-up for API clients that omit `wholeEvent` passed the server type check, ESLint, and all 15 results in `node --env-file=.env.example --import tsx --test test/integration/demo.test.ts` after a server build. The resize regression now updates the area through the API without sending the flag before extending the event (ZON-01, AC-004-01).

The organizer UI follow-up (EVT-01, EVT-02, ZON-01, ACT-01 and AC-003-02–03, AC-004-01–03) passed the web type check and Vite build, ESLint, all 19 Vitest tests, and all three tests in `playwright test --config playwright.demo.config.ts`. The walkthrough verified the repeated-time prompt, automatic meeting-point approval, activity selection through the library, and check-in count refresh while live. Hosted staging verification follows deployment.

The organizer UI review follow-up (EVT-01–02, AC-003-02–03) passed the web type check and Vite build, ESLint, `git diff --check`, and all five tests in `playwright test --config playwright.demo.config.ts`. Browser regressions verify that polling stops after both HTTP 401 and 404 and manual refresh displays the error.

The publish capacity guidance follow-up (EVT-01, ZON-01, ACT-01, AC-004-01–02) passed server and web TypeScript, the Vite build, ESLint, `git diff --check`, `node --env-file=.env.example --import tsx --test test/integration/*.test.ts` (33 tests), and `playwright test --config playwright.demo.config.ts` (6 tests). The integration regression verifies the exact draft and publish error, and checks publication after correcting the capacity. The browser verifies one-person form warnings and the draft editor link. Hosted CI and staging verification follow review.

The PR #16 follow-up (EVT-01, ZON-01, ACT-01, AC-004-01–02) passed server and web TypeScript, the Vite build, ESLint, `git diff --check`, all 33 integration tests, and all 7 tests in `playwright test --config playwright.demo.config.ts`. Browser coverage verifies a catalog minimum of three and both fix links when the draft and a separate area need edits.
