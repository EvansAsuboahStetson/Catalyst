# Social Windows verification

This change covers ATT-02 and WIN-01, with local evidence for AC-005-01 and AC-005-02 and the Social Window portion of AC-005-05. Crew membership and consent checks follow in a separate change.

- `pnpm lint`, `pnpm typecheck`, and `pnpm build` passed.
- `pnpm db:migrate` completed twice against the same disposable PostgreSQL fixture.
- `pnpm test:local` passed against that fixture using local Chrome. This includes 19 unit and health tests, 27 integration tests, four browser tests, one provider proof, and three release checks.
- The initial GitHub Actions run failed at the exact guest preview expiry boundary. The updated lookup compares expiry directly in PostgreSQL. The failing case and the new window lifecycle tests passed locally. GitHub Actions for the updated commit and the synthetic Free staging walkthrough remain pending.

Extensions add 15 or 30 minutes to the current expiry, capped at the event end. Opening, extending, or resuming requires a live event. Guests can pause or close a window while the event is paused. Pausing keeps the unused time and resuming applies it up to the event end. Reopening starts a new version. Extension keeps the current version.

## Crew membership and consent

- `pnpm lint`, `pnpm typecheck`, and `pnpm build` passed on Node 24.22.3 with pnpm 11.25.0.
- `pnpm db:migrate` applied the migrations to disposable PostgreSQL 18.7 and passed a second run against the same database.
- `pnpm test:local` passed with 19 unit and health tests, 28 integration tests, four browser tests, one provider proof, and three release checks. The crew integration test covers AC-005-03 through AC-005-05, including two concurrent requests for the fourth seat and a delayed consent grant after withdrawal. The browser walkthrough covers check-in, joining by code, individual consent, pause and resume, withdrawal, and revoked access.
- GitHub Actions runs on the staging pull request. Free staging deployment and its synthetic two-guest walkthrough follow after review and merge.

### Crew lock review follow-up

- Before the fix, the AC-005-06 regression received HTTP 200 when it tried to grant consent while the crew was forming. It now receives HTTP 409.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, two `pnpm db:migrate` runs, and `pnpm test:local` passed with the same pinned Node and disposable PostgreSQL setup. The browser checks cover hiding the code and consent controls in their respective states, then showing the review notice and replacement code after unlock.
- The focused integration run passed all 14 checks, including preserving the remaining members' consent after a guest leaves a locked crew. Updated CI and the hosted walkthrough are pending.

### Crew join follow-up

- AC-005-05 now verifies that after ten crew join attempts in a one-minute window, the same attendance receives HTTP 429 with `Retry-After`, while a different guest can still join. Successful idempotent replays do not consume another attempt. The limit is per check-in and uses an in-memory counter per API instance, which resets on restart.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm db:migrate`, and all 28 `pnpm test:integration` checks passed. Browser and hosted staging checks were not rerun for this follow-up.

- The AC-005-04 expiry fixture now puts one member's window one second in the past. Setting expiry to PostgreSQL's current timestamp made the assertion sensitive to the API clock's millisecond precision. After the fixture change, `pnpm lint` and all 28 `pnpm test:integration` checks passed against disposable PostgreSQL. GitHub Actions and the hosted walkthrough remain pending for this change.
