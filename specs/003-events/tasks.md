# Spec 003 implementation tasks

**Implemented locally. See [verification](verification.md).**

| Task | Depends on | Requirements and checks | Deliverable and verification |
| --- | --- | --- | --- |
| T01 Event, attendance, and publishing schema | Spec 003 approval, Spec 002 local acceptance | EVT-01, ZON-01, ACT-01, ACT-02, AC-003-02 and AC-003-08 | Add forward migrations for event, organization-scoped assignments, minimum setup, attendance, and guest session binding. Apply `pnpm db:migrate` on clean and upgraded local databases. Run `pnpm test:integration`. |
| T02 Organizer event operations | T01 | EVT-01–EVT-03, AC-003-02–AC-003-04 and AC-003-08 | Implement draft and state actions, server clock and publish checks, end states, revisions, and audit. Define request validation and finalize [the API contract](contracts/api.md) as OpenAPI. Run `pnpm test:unit` and `pnpm test:integration`. |
| T03 Invitation, check-in, and guest session | T01–T02 | EVT-03, ATT-01–ATT-02, AC-003-03–AC-003-10 | Implement token and code handling, preissued pending cookie, activation and retry, count and expiry, and scoped revocation. Exercise the last-seat and pause or rotation race tests with `pnpm test:integration`. |
| T04 Organizer and guest screens | T02–T03 | EVT-01–EVT-03, ATT-01–ATT-02, AC-003-01 and AC-003-10 | Add the accessible organizer form and state controls, copy and QR actions, guest preview, consent form, and confirmation. Run `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `pnpm test:e2e`. |
| T05 Two-browser acceptance | T04 | EVT-01–EVT-03, ATT-01–ATT-02, AC-003-01–AC-003-10 | Run and record the full walkthrough and failure simulations. Verify the existing Foundation and Spec 002 checks with `pnpm test:local`. Leave the tested local app available for founder review. |
