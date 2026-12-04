# Spec 002 Identity, organizations, and guest sessions

**Approved · Implemented locally**

Establish the identity and authorization needed for [Spec 003](../003-events/spec.md). On the existing local Docker Compose stack, a tester signs in as a synthetic organizer, opens an organization, and can sign out. Guests get their own event-scoped session during check-in. The verified [local Foundation](../001-foundation/verification.md) is the dependency for this spec. Hosted acceptance remains part of the [approved design](../../docs/architecture/catalyst-design.md) for a future deployment decision.

## Requirements

| ID | Local behavior | Design basis |
| --- | --- | --- |
| IDN-01 | Show **Sign in as demo organizer** at `/organizer` when the local demo is enabled. The server selects a seeded synthetic identity and issues an organizer session. Reload preserves sign-in. Sign-out revokes it. | §3 verified identity boundary, §7 secure sessions |
| IDN-02 | List organizations where the organizer has active membership. Seed one demo organization for the fastest walkthrough and allow an eligible organizer to create another. Create the organization and its initial owner membership in one transaction. | §3 organizer owner and tenancy, G1 |
| IDN-03 | Resolve actor identity from the session and permissions from current database membership. Owners operate events in their organization. Staff need an explicit assignment and operation grant on the event. Guests have access only to their own event attendance. API and event socket authorization use the same rules. | §3 roles and authorization, G4 |
| IDN-04 | Define pending guest sessions for a join attempt and active sessions bound to attendance. Use opaque, event-scoped credentials, expiry, and revocation. Preserve a valid guest session through reload and keep organizer and guest sessions independent. Spec 003 wires issuance and activation to its event and attendance transaction. | §3 guest identity, §7 guest reconnection and retention |

## Local sign-in and permissions

Use an explicit opt-in on the loopback Compose stack. Resolve the demo identity on the server from a deterministic seed. The sign-in request carries no user, organization, role, or external identity choice. Use the same application session and membership authorization that a future managed login would use. The app rejects local demo configuration when running in a hosted mode or on Render. A seeded second organization and a staff identity serve test coverage.

Organization creation requires an organizer session and server-granted organizer eligibility. It gives that actor ownership of the newly created organization only. Treat a revoked membership or event staff assignment as a loss of access on the next request and on event socket authorization. A join link opens an attempt. Event membership and privileges come from the server-side attendance and permission records.

## Session and data boundaries

Use opaque high-entropy tokens, store only their digests, and issue HttpOnly, host-only, SameSite cookies. The loopback HTTP demo uses local cookies. Hosted cookies require HTTPS and Secure attributes. Protect mutations with origin checks and session-bound CSRF proof. Pending guest access is limited to the join attempt. Active guest access expires 24 hours after the earlier of the scheduled end or an actual end or cancellation, subject to earlier revocation.

Managed sign-in, live MFA, account recovery, and real guest account upgrades belong to a future verified identity release. This draft keeps verified issuer and subject as the identity boundary for that work. Platform administration and the broader safety workflow remain under Spec 008. The local demo runs with synthetic identities and the existing database, with no paid tenant or provider credentials required.

See the [acceptance criteria](acceptance.md), [plan](plan.md), [tasks](tasks.md), [data model](data-model.md), [API contracts](contracts/api.md), and [local verification](../003-events/verification.md).
