# Spec 007 implementation tasks

| Task | Dependencies | Requirements and acceptance | Verify |
| --- | --- | --- | --- |
| Add nullable lifecycle fields, indexes, and runtime grants | Spec 006 schema | MAT-02, SPK-04, AC-007-08 | Apply and replay `pnpm db:migrate`; run `pnpm db:generate` and the matching database integration tests. |
| Record arrival and completion under the shared event lock | Lifecycle migration | SPK-01–04, MAT-02, AC-007-01–05 | Run the matching timing unit tests and the two-guest local integration scenario. |
| Reconcile deadline and eligibility changes; release holds and reservations | Lifecycle transitions | EVT-02, CREW-02, SAF-01, AC-007-04–07 | Run integration tests for abandonment, worker restart, withdrawal, pause, area closure, and attendance revocation. |
| Add scoped organizer cancellation and guest actions | Lifecycle transitions | SPK-03, SAF-01, AC-007-09 | Run authorized, cross-tenant, stale revision, and replay integration cases. |
| Show arrival, waiting, prompt, completion, and terminal state on guest pages | Guest API | SPK-01–04, AC-007-01–03, AC-007-05, AC-007-07 | Run Playwright against two independent guest sessions. |
| Verify the staged candidate | Reviewed PR into `staging` | AC-007-01–09 | Follow the [staging walkthrough](plan.md#staging-walkthrough) and record the deployed candidate and outcomes. |
