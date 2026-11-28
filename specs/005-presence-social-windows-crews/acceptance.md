# Spec 005 acceptance checks

**Approved by founder · November 28, 2026**

| Check | Requirements | Expected evidence |
| --- | --- | --- |
| AC-005-01 | ATT-02, WIN-01 | Check in and verify availability is closed. Open each supported duration, reload, and compare the expiry with server time. Close the window and confirm check-in persists. |
| AC-005-02 | WIN-01 | Exercise extension, pause with saved duration, resume, reopening, and exact expiry. Verify event pause leaves the timer running and ending or cancelling closes open and paused windows. Reject unsupported durations and stale mutations. |
| AC-005-03 | CREW-01 | Create a crew, join by code as a second guest, and verify explicit enrollment. Reject cross-event codes, duplicate active membership, and joins beyond the approved capacity, including concurrent attempts for the last slot. |
| AC-005-04 | CREW-02 | Verify crew availability requires each member's consent and open window. Withdraw consent, close a member's window, or change membership and verify the prior eligibility is invalidated without splitting the crew. Reject a delayed grant after that guest withdraws and a delayed leave after they rejoin. |
| AC-005-05 | ATT-02, WIN-01, CREW-01, CREW-02 | Deny unauthorized, revoked, expired, and cross-event guest requests. Verify scoped reads and idempotent retry behavior. |
| AC-005-06 | CREW-01, CREW-02 | Reject consent grants while forming and joins while locked. Reject stale lock and unlock requests. Verify unlocking clears consent and replaces the code, while leaving a locked crew preserves the remaining members' consent. |

Run lint, typecheck, build, migration replay, and `pnpm test:local` with disposable fixtures. Record the reviewed commit, CI results, and the two walkthroughs on Free staging using synthetic data.
