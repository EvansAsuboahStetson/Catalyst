# Social Windows verification

This change covers ATT-02 and WIN-01, with local evidence for AC-005-01 and AC-005-02 and the Social Window portion of AC-005-05. Crew membership and consent checks follow in a separate change.

- `pnpm lint`, `pnpm typecheck`, and `pnpm build` passed.
- `pnpm db:migrate` completed twice against the same disposable PostgreSQL fixture.
- `pnpm test:local` passed against that fixture using local Chrome. This includes 19 unit and health tests, 26 integration tests, four browser tests, one provider proof, and three release checks.
- GitHub Actions and the synthetic Free staging walkthrough are pending review and deployment.

Extensions add 15 or 30 minutes to the current expiry, capped at the event end. Opening or extending requires a live event. Guests can pause or close a window while the event is paused. Reopening starts a new revision.
