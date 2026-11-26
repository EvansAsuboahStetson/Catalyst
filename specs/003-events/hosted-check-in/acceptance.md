# Hosted check-in acceptance

Record each result against the source SHA and, for hosted checks, the staging image digest. Use synthetic identities, events, and attendance in local, CI, and staging runs. The hosted rehearsal requires separate setup approval.

| Check | Requirement | Expected evidence |
| --- | --- | --- |
| AC-HCI-01 | HCI-01 | Confirm separate staging and production issuer, audience, origin, roles, database markers, and service credentials. Test startup rejection for mixed bindings, missing settings, and local fixture or demo configuration in hosted mode. Record isolation evidence under AC-03 and AC-10. The owner verifies production settings at commissioning. |
| AC-HCI-02 | HCI-02 | An enrolled organizer completes MFA, opens the enrolled organization, and creates an event. An unenrolled or disabled user, revoked membership, invalid callback, or other-tenant token grants no organizer access. Exercise logout and replay of the revoked cookie. Verify that a provider role claim cannot grant app privileges. |
| AC-HCI-03 | HCI-03 | An allowlisted tester gains staging browser, API, polling, and WebSocket access. Deny unapproved, expired, and revoked tester sessions and reconnects. An authorized tester can check in using a distinct guest session and has no organizer capability. Verify publicly reachable health probes and no-index controls. |
| AC-HCI-04 | HCI-04 | Run the create, publish, invite, check-in, reload, and count walkthrough on staging using mobile Safari and Chrome in separate guest sessions. Decode the QR and verify its HTTPS origin. Test link rotation, full capacity, replay, code limits, event pause and resume, versioned consent, and scope across two events. Check-in leaves availability closed. |
| AC-HCI-05 | HCI-05 | Rehearse pausing and closing check-in and revoking an identified test attendance. The targeted guest loses access and their seat releases once. A different organization's owner and a guest are denied. Before admitting real guests, test the designated support and revocation procedure with a synthetic report. |
| AC-HCI-06 | HCI-06 | Verify guest expiry at the specified cutoff. Check app, ingress, and identity logs for redaction of codes, tokens, and guest display names. Before real guest admission, approve the notice and support contact, prove cleanup against synthetic rows and a restored backup, and document the retention owner and any permitted exceptions. |
| AC-HCI-07 | HCI-07 | Record passing PR results and branch protections. Build and scan one reviewed staging image. Verify its resolved digest in web and worker and record staging check-in, migration, recovery, rollback, and restore using AC-12 through AC-18. The owner verifies the exact manifest and records the synthetic production rehearsal. |
| AC-HCI-08 | HCI-08 | Record dated cost and quota assumptions, MFA coverage for both tenants, private branch protection and reviewer eligibility, scoped migration grants, and founder approval of the cap before provisioning. Record any pricing or entitlement gap for review. |

## Verification commands

- Run `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm test:local` against disposable PostgreSQL. Include the existing local organizer and guest suite in the GitHub PR check.
- Run the staging smoke suite with operator-supplied synthetic tester sessions after deployment. Add the phone walkthrough and revocation checks to the evidence linked by the staging release manifest.
- Rehearse `pnpm release:verify` with the stage manifest, evidence, and a fixture approval. The owner uses the protected approval for production. [Foundation release checks](../../001-foundation/acceptance.md#deploy-and-promote)
