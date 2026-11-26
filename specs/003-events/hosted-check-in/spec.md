# Hosted check-in

**Approved for local implementation and GitHub checks · 2026-11-26**

Deliver the existing create-and-join flow over HTTPS. The first production milestone is an owner-operated rehearsal with one organization, one event, and invited people using synthetic check-ins. A verified organizer publishes the event, opens check-in, and shares a link or QR code. A guest opens it on a phone, reviews the policy, self-attests, checks in, and can reload their own confirmation. The organizer sees the updated count.

Use the current event lifecycle, one approved meeting point, the Conversation starter activity, and the existing check-in transaction. Zones and activity management continue in Spec 004. Social Windows, crews, matching, and reconnection follow their planned specs. [Foundation](../../001-foundation/spec.md) · [Identity](../../002-identity/spec.md) · [Event setup and check-in](../spec.md)

## Requirements

| ID | Hosted behavior | Approved basis |
| --- | --- | --- |
| HCI-01 | Bind each hosted instance to its environment, HTTPS origin, database marker, identity issuer, and audience. Use separate resources, database roles, secrets, and identity tenants for staging and production. Serve synthetic demo sign-in only in its approved local context. | FND-02, FND-05, IDN-01 |
| HCI-02 | Verify organizer sign-in through the approved OIDC provider with MFA. Resolve the verified issuer and subject to an explicitly enrolled organizer and current organization membership. Derive privileges from Catalyst records. | FND-04, IDN-01–03 |
| HCI-03 | Require a managed allowlisted tester session for staging app, API, and socket access. Apply the gate to guest testers in separate browsers. Organizer permissions require a distinct organizer session. Keep health and tester sign-in entry points reachable and mark staging pages no-index. | FND-05, AC-10–11 |
| HCI-04 | Generate shareable HTTPS links and QR codes from the configured origin. Preserve schedule, capacity, consent, entry code, replay, revocation, and event scope checks. Check-in leaves availability closed. | IDN-04, EVT-01–03, ATT-01–02 |
| HCI-05 | The enrolled owner operates the first production event, controls invitation distribution, can close or pause check-in, and can revoke identified attendance by its event-scoped reference. Provide a staffed route for help and reports before real guest use. | EVT-02–03, SAF-01–02 |
| HCI-06 | Apply an approved versioned notice and preserve the existing guest access cutoff. Approve consent, support, data retention and permitted exceptions, and a tested cleanup procedure before admitting real guests. | IDN-04, ATT-01, design §7 |
| HCI-07 | Integrate reviewed PRs into `staging`. Prove one immutable image with synthetic staging data and record deployment, migration, recovery, and check-in evidence. The owner approves and deploys that exact image. `main` holds the approved production release record. | FND-03, FND-06–08, AC-12–18 |
| HCI-08 | Confirm provider plans, region, workspace topology, and budget before commissioning resources. Verify identity and MFA entitlements, reviewer eligibility and private branch rules, the migration credential and its grants, and metered costs. | FND-03–05, AC-06–09 |

## Release and review decisions

- **Testing order.** Start with local and CI verification at $0 in new provider spending. Consider a disposable, synthetic-data staging rehearsal if testers need a shared HTTPS link and the identity, access, and migration requirements can be met within free allowances. Record release evidence later on the approved staging topology before owner promotion. [Free testing phase](../../001-foundation/providers.md#free-testing-phase)
- **First production use.** Approve the owner-operated synthetic rehearsal. Admission of real guests depends on the agreed event scope, consent, and support and revocation procedure.
- **Data handling.** Guest access ends 24 hours after the earlier of scheduled end or actual end or cancellation, or earlier on revocation. The design calls for anonymizing or deleting raw participation data 30 days after the event, subject to documented safety and legal retention. For the first real event, propose an owner-run cleanup procedure and rehearse it with synthetic data, including after a restore.
- **Access and spend.** The approved testing budget is $0 in new provider spending. Get founder approval for the specific preview setup, even at $0. Confirm the designated reviewer, owner and tester enrollment, and migration credential handling before applying those settings. [Budget proposal](../../001-foundation/providers.md)
- **Promotion.** Exact staged digest approval and production commissioning belong to the owner. The development checks and hosted candidate each have their own evidence. [Foundation acceptance](../../001-foundation/acceptance.md)

See the [acceptance checks](acceptance.md), [implementation plan](plan.md), [tasks](tasks.md), [data model](data-model.md), [API changes](contracts/api.md), and [verification record](verification.md).
