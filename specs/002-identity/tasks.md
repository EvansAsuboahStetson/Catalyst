# Spec 002 implementation tasks

**Implemented locally. See [verification](../003-events/verification.md).**

| Task | Depends on | Requirements and checks | Deliverable and verification |
| --- | --- | --- | --- |
| T01 Local identity and schema | Spec 002 approval, verified local Foundation | IDN-01–IDN-02, AC-002-02 and AC-002-04 | Add validated demo configuration, synthetic seed, and forward migrations for identity and membership. Run `pnpm db:migrate` twice and verify that a seed rerun creates no duplicate rows with `pnpm test:integration`. |
| T02 Sessions and scoped policy | T01 | IDN-01 and IDN-03–IDN-04, AC-002-03 and AC-002-05–AC-002-08 | Add cookie handling, session and CSRF verification, authorization, revocation, and guest-session primitives. Run `pnpm test:unit` and `pnpm test:integration`. Finalize the [draft API contract](contracts/api.md) as OpenAPI. |
| T03 Organizer UI and local acceptance | T01–T02 | IDN-01–IDN-03, AC-002-01 and AC-002-08 | Add organizer route, demo sign-in, organization selection and create, and sign-out. Include the browser cases in the local test entrypoint while retaining the existing Foundation cases. Run `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `pnpm test:local`. |
| T04 Event integration handoff | T02–T03, Spec 003 approval | IDN-03–IDN-04, AC-002-06–AC-002-08 | Pass the permission and session interfaces to Spec 003. Verify the persisted event scope and two-browser isolation with the Spec 003 integration and E2E tests. |
