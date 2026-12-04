# Catalyst — Product and engineering design

**Version 0.2 · Founder-approved · 2026-11-25**

This design defines Catalyst's product scope, state contracts, and deployment controls. The founder approved design v0.2 on 2026-11-25, including Option A and the pilot scope. Implementation requires approval of the relevant feature spec. Numeric thresholds are initial test targets. Changes after approval require an amended spec or architecture decision record (ADR).

## 1. Intent and scope

Catalyst helps people already at an event meet through short, voluntary shared experiences. Organizers supply the venue, audience, approved meeting zones and resources; Catalyst coordinates availability, activities, groups and subsequent mutual reconnection. The product is experience-first, not profile-first. Success is measured by completed positive real-world interactions and returning organizers, not screen time.

The founder selected Option A (Render, React, NestJS, PostgreSQL) for managed infrastructure, startup speed, low maintenance and cost, and a path to scale. Staging and production are the two persistent hosted environments. Developers run the stack locally for development.

The approved pilot is a free, organizer-led, mobile-first web application for adults in the US. Attendees self-attest that they are 18 or older and can join as guests. Organizers use verified accounts, and persistent attendee accounts are optional. Catalyst uses curated activity templates and deterministic matching to support friendships and social connection. Attendees may choose private post-interaction reconnection. Romance-specific preferences and matching, ticketing, payments, direct messaging, a public attendee directory, and AI-dependent matching are deferred. The initial market, provider contracts, legal review, and brand availability remain open.

### Goals / non-goals

- G1: an organizer can configure and operate a real event with minimal setup.
- G2: an attendee or intact crew can join and receive a relevant optional activity within their availability window if sufficient compatible participants and capacity exist.
- G3: invitations, capacity and membership remain correct under concurrency, retries, reconnects and cancellation.
- G4: consent, safety, privacy and tenant boundaries are enforceable server-side.
- G5: a small team can ship tested releases with reliable rollback and manageable costs.
- Non-goals: ticketing, event marketplace, native apps, location tracking, face recognition, profile browsing, dating scores, public rejection, mandatory games, automated contact scraping, custom ML, microservices, multi-region deployment, payment subscriptions in first pilot.
- Anti-goals: forced socialization, hidden enrollment, public popularity, organizer access to private interest, artificially inflated participation metrics, production changes by autonomous AI agents.

## 2. Approaches considered

| Approach | Trade-off | Decision |
| --- | --- | --- |
| A. Render + React + NestJS + PostgreSQL | Own core state and matching; operate small managed services | Selected by founder |
| B. Next.js + Supabase + Vercel | Fast managed primitives; more platform-specific backend integration | Not selected |
| C. Vercel + Render + Supabase | Specialized services; increased vendor and integration overhead | Not selected |

Option A uses a modular monolith and a worker. Render Blueprints describe supported resources. Document settings that require manual management or separate API operations. Introduce Terraform only if a specific integration justifies it. Secondary providers are subject to the Spec 001 compatibility and budget checks.

## 3. Roles and authorization

- A guest attendee can join with an event-scoped session, accept policies, set availability, create or join a crew, respond to invitations, check in to an activity, report or block, give feedback, and choose private reconnection while the session is valid.
- A registered attendee has guest capabilities plus access to eligible persistent connections, account recovery, and deletion. Attendees can participate with a guest session or a registered attendee account.
- Organizer owner: manage organization, staff, events, zones, approved activities, aggregate reporting, billing when implemented.
- Organizer staff operate and moderate assigned events according to explicit permissions, including revoking event attendance and guest session access. Billing and global roles are restricted to their authorized roles.
- Platform admin: restricted operational/moderation tools, mandatory MFA, audited access, no unrestricted raw private-interest browsing.

Verify each resource access by membership and tenant context. Derive actor identity from the authenticated session. Check event membership for event sockets and all event actions. Event links authorize only a join attempt. A guest can explicitly confirm an upgrade with a verified identity while the guest session is valid. Migrate eligible session-owned data and existing moderation restrictions transactionally and revoke the guest credential. Session recovery requires a linked verified identity.

## 4. Product requirements

| ID | Requirement | Acceptance summary |
| --- | --- | --- |
| EVT-01 | Organizer creates draft with event title, category, timezone, start/end, capacity and approved zones | Cannot publish without one usable zone, valid dates and eligible activity |
| EVT-02 | Publish, open check-in, pause, resume, end or cancel an event | Authorized staff only. Ordinary pause cancels pending offers and allows confirmed or in-progress Sparks to proceed. Ending or cancelling closes availability and cancels unfinished Sparks. |
| EVT-03 | Generate expiring/revocable event QR/link and optional entry code | Link grants only join attempt; host can rotate/revoke; remote join risk clearly stated |
| ZON-01 | Configure named public zones, directions, accessibility, capacity, hours and resources | Only approved, active zones with sufficient free capacity assigned |
| ZON-02 | Staff can close a zone immediately | Cancel all unfinished Sparks assigned to that zone and notify affected participants. Any replacement invitation uses an approved zone and requires fresh acceptance. |
| ATT-01 | Browser-based join with display name, adult attestation, policies, optional interests and accessibility preferences | No install or email required for basic event participation; opt-in explicit |
| ATT-02 | Presence and availability must be separate | Checking in never automatically opens a Social Window |
| WIN-01 | Open a 15- or 30-minute Social Window, extend it, or pause it | Use the server clock. An offer must fit within the remaining time of every assigned participant. |
| CREW-01 | Create/join a temporary event-scoped crew via code | Each member opts in independently; suggested max 4 initially; no automatic enrollment |
| CREW-02 | Crew availability and invitation acceptance | All participating members consent; changes invalidate stale offers; no forced split |
| ACT-01 | Curated activity templates with duration, group sizes, zone/resource needs, accessible alternatives | Only compatible activities offered; no arbitrary AI-generated venue resources |
| ACT-02 | Organizer may enable/disable templates and staff may suspend activity | Disabled templates excluded from new matches |
| MAT-01 | Form a compatible group from available attendees or consenting crews | Respect event, timing, block lists, capacity, resource and crew constraints. Fit the offer, arrival, and activity within the earliest participant window expiry. |
| MAT-02 | Temporary exclusive holds, expiry, retry and fairness | At most one active hold per attendee. Provisional and confirmed reservations count against capacity. Verify the oldest-eligible fallback with continuously arriving compatible attendees. |
| SPK-01 | Invite privately, accept or decline, and expire | Confirm meeting details only after all required accepts and a valid reservation. Validate the deadline after acquiring locks. Keep each response private. |
| SPK-02 | Confirm meeting zone, group code, directions and attendance | QR/arrival self-report optional; no claim of verified physical presence from join link |
| SPK-03 | Start activity and deliver short prompts | One shared activity state; participants may leave/report; host can cancel |
| SPK-04 | Complete/expire/cancel activity and collect optional feedback | Release all holds once; no false completion for no-shows |
| CON-01 | Private selection after a shared completed Spark | Eligible attendees who took part may select each other privately. Reveal the result only after mutual consent, within the applicable guest or registered access period. |
| CON-02 | Mutual connection and contact sharing | Use a unique canonical pair. Require verified accounts on both sides for persistent access and separate consent for specific contact details. A block revokes in-app access. |
| SAF-01 | Block, report, staff suspension and escalation | Prevent matching between blocked identities and revoke affected connections immediately. Staff can revoke identified event attendance, cancel affected offers, and disconnect revoked sockets. Audit moderation actions. |
| SAF-02 | Event safety and accessibility | Clear public meeting points, easy opt-out, no coercion; venue emergency contact as supplied by organizer |
| ANA-01 | Organizer aggregate reporting | Distinguish visits, unique check-ins, offers, confirmed/attended/completed Sparks, survey response denominators |
| ADM-01 | Platform incident and organizer management | Audited RBAC, minimal sensitive data, emergency suspension controls |

### Example flow

Organizer creates a 200-person rooftop event, enables music trivia and conversation prompts, and approves lounge/patio zones. Six guests form two crews of three. All six open compatible 15-minute windows. System reserves six spaces at the lounge, sends an optional invitation and confirms only after each member accepts before deadline. Guests receive the same group code and meeting directions, check in, complete the activity and choose whether to reconnect. If capacity is lost or a member declines, cancel the offer, release holds and requeue still-eligible consenting members. No reason identifying a decliner is revealed. An event need not have a physical map; one recognizable approved meeting point suffices.

### State contracts

- **Event.** `DRAFT → PUBLISHED → LIVE ↔ PAUSED`. `LIVE` and `PAUSED` can transition to `ENDED`. Any nonterminal event can transition to `CANCELLED`. Enforce host permissions and treat `ENDED` and `CANCELLED` as terminal.
- **Social Window.** `OPEN → PAUSED/CLOSED/EXPIRED`. Reopening creates a new version or window. The server clock governs availability separately from presence.
- **Spark.** `OFFERED → CONFIRMED → IN_PROGRESS → COMPLETED`. `OFFERED` can transition to `EXPIRED` or `CANCELLED`. `CONFIRMED` and `IN_PROGRESS` can transition to `CANCELLED` or `ABANDONED`. Terminal states allow only audited corrective metadata. A `PENDING` invitation can be accepted, declined, expired, or withdrawn. Confirmation requires every assigned acceptance, a valid reservation, and current eligibility under the matching transaction. An accepted participant may withdraw at any time. Starting and continuing require a quorum and intact participating crews. If either fails, cancel or abandon the Spark and use a fresh offer for any replacement. Completion requires a quorum start and recorded completion by a quorum or by authorized staff with an audit entry. Track actual attendees separately from invitees.
- **Connection.** Reciprocal private intents between eligible attendees of the same completed Spark create one canonical undirected connection. The applicable session or account rules govern visibility and persistence. A block or revocation ends in-app access.

### Event pause and zone closure

An ordinary event pause closes matching and confirmation immediately, cancels every `OFFERED` Spark, and releases its holds and reservation. `CONFIRMED` Sparks can start and `IN_PROGRESS` Sparks can finish while the event is paused, subject to the safety, timing, and quorum rules. Open Social Windows continue counting down. On resume, match only participants who remain eligible.

Closing an approved zone makes it ineligible immediately and cancels all `OFFERED`, `CONFIRMED`, and `IN_PROGRESS` Sparks assigned to it. Release the holds and reservations and notify affected attendees privately. The matcher may offer a replacement in another approved zone to still-eligible attendees. Each participant must accept the replacement independently, with intact crew consent. Ending or cancelling an event closes any remaining Social Windows and cancels unfinished Sparks.

Pausing availability or withdrawing consent invalidates any pending offer for the attendee. After confirmation, a withdrawal or attendance revocation triggers the quorum and crew integrity rules. A new block cancels any unfinished Spark shared by the two affected identities. Notify participants without identifying who withdrew, was removed, or blocked someone.

## 5. Architecture and repository

React + TypeScript + Vite + Tailwind + shadcn/ui; NestJS TypeScript API and worker; PostgreSQL + Prisma; Socket.IO; pg-boss proposed for durable jobs (verify version compatibility and transaction semantics before adoption); pnpm workspace; Docker; OpenAPI; Jest for API, Vitest for UI/shared, Playwright E2E; structured logs and Sentry; optional PostHog only with privacy-safe event capture. Use managed OIDC authentication for organizers and registered attendees; evaluate provider during foundation spec for separate tenants, MFA, exportability, costs and guest upgrade. Use secure event-scoped server sessions for guests. No custom password storage. Resend proposed only when transactional email needed; Stripe deferred; object storage deferred until actual uploads needed. No runtime AI requirement.

```text
apps/web/                 attendee, organizer, admin routes
apps/api/                 NestJS HTTP and socket gateway
apps/worker/              durable background jobs
packages/database/        Prisma schema, migrations, DB helpers
packages/contracts/       versioned API DTOs and event schemas
packages/ui/              shared accessible components
packages/shared/          pure domain helpers
packages/config/          validated runtime config
specs/                    approved feature specs, plans, tasks, tests
docs/architecture/        design, ADRs, threat model
docs/runbooks/            deployment, incidents, restore
infrastructure/           Render configuration and provisioning notes
.github/workflows/        CI, image build, staging deploy, release
AGENTS.md                 agent workflow (to be drafted after approval)
CONSTITUTION.md           product and engineering invariants
compose.yaml              local Postgres and services
```

Each environment has one paid Render web service that serves compiled React assets and NestJS API and socket routes under the same origin, one paid worker that runs the same image with a worker entrypoint, and its own paid PostgreSQL database. Same-origin delivery simplifies cookies, CSRF, and CORS. Browser runtime configuration permits immutable image promotion. Web and backend can be separated later if measured load or release needs justify it. Worker and API share domain modules and coordinate through durable database state and an outbox. PostgreSQL notifications wake the API, which serves socket hints and periodically reconciles from the database. Clients refetch on reconnect and deduplicate by event ID and version. Before horizontal API scaling, implement and test a cross-instance Socket.IO adapter and any required session affinity or WebSocket-only transport policy.

### Data model (logical)

| Entity | Core fields / invariant |
| --- | --- |
| Organization / Membership | org_id, user_id, role, status; unique membership |
| User / GuestSession | External account identity or event-scoped session hash, with revocation and expiry |
| Event / Attendance | org_id, event_id, status, UTC timestamps, timezone, attendee id; unique event attendee |
| Zone / ZoneReservation | event_id, capacity, enabled, resource tags, slot/time range; serialize overlapping reservations |
| ActivityTemplate / EventActivity | template version, resource needs, duration, min/max, accessibility, enabled |
| SocialWindow | event + attendee, expires_at, version; at most one active window |
| Crew / CrewMember | event scoped, active membership unique, consent version |
| Spark / SparkParticipant | state, revision, reserved zone, activity snapshot, deadlines; unique participant per Spark |
| AttendeeHold | unique event + attendee active hold; expiry; transactional reservation/release |
| ConnectionIntent / Connection | Private directed intent with expiry and source eligibility. Unique canonical pair, with access scoped to guest sessions or verified accounts. |
| Block / Report / AuditLog | private, least privilege, append-only audit of privileged actions |
| Outbox / Job | event ID, idempotency key, attempts, next run, status; durable retry |
| Feedback | optional rating; one per participant per Spark; aggregate safely |

Use UUIDs, foreign keys, check constraints, indexes on event/state/expiry, canonical pair uniqueness, UTC server clock and explicit retention policy. Use raw SQL where Prisma cannot express needed constraints; migrations reviewed. Never rely on application-only capacity checks. No PII in job payloads unless required.

### Matching and concurrency

1. Run per-event matching on eligible availability changes and a periodic recovery sweep. Coalesce jobs. Acquire the event-scoped database transaction lock before reading attendees, crews, windows, recent presence, blocks, activities, zone schedules, and reservations. Use the same locking protocol and a consistent row lock order for offer creation, responses, expiry, and changes that can invalidate eligibility, including withdrawal, crew changes, blocks, attendance revocation, event state changes, and zone closure. [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html)
2. Require the same live event, active consent, enough time for the full offer and activity, an attendee free of active holds and conflicting blocks in either direction, intact consenting crews, a permitted group size, an accessible approved zone with capacity, and an enabled activity. Presence comes from recent self-confirmation or app activity. Use explicit activity and accessibility preferences for compatibility.
3. Rank eligible candidates with deterministic tie-breaking using shared activity preferences, waiting time, novelty, and event policy. Example weights to validate are 40% shared interests, 40% waiting time, and 20% novelty. Cap repeated offers and use bounded search with a fallback that prioritizes the longest-waiting feasible attendee or crew. Measure wait time when a feasible match is available, including under sustained arrivals.
4. Revalidate eligibility and reserve space under the transaction lock. Write the Spark, invites, attendee holds, zone reservation, and outbox in the same transaction. Enforce unique active holds in PostgreSQL. Include provisional and confirmed reservations in the capacity check for the reserved time interval. Keep external network calls outside the transaction.
5. Accept with an idempotency key and the expected offer revision. Read the database wall clock after acquiring the relevant locks and reject an acceptance at or after the deadline, including when it waited for a lock past the deadline. On final acceptance, recheck that the event is live, the reservation and zone are valid, and all participants still meet timing, consent, crew, and safety requirements. Commit confirmation and its outbox record together. A decline, expiry, or cancellation releases the holds and reservation once in the same transaction as the state change. Requeue still-eligible participants with the applicable cooldown. [PostgreSQL clock semantics](https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT)
6. Worker jobs are at-least-once; no exactly-once claim. Outbox relay retries with bounded backoff, dead-letter alert and replay tooling. Socket updates are hints; API state is canonical. On process restart, sweep stale offers and holds. On graceful shutdown stop accepting jobs, finish or relinquish leases safely.

### Pilot timing

Social Windows open for 15 or 30 minutes. Budget 90 seconds for an offer, up to three minutes after confirmation for travel and arrival check-in, and five to ten minutes for the activity. Plan for confirmation just before the response deadline. Travel and check-in share the arrival allowance, so the full schedule requires 9½ to 14½ minutes of remaining availability at offer creation.

Offer a Spark only if the zone can be reached within the arrival allowance using an accessible route for the group. The latest planned finish must fall no later than the earliest participant's window expiry, the event end, or the zone's approved closing time, whichever comes first. Reserve capacity from the earliest possible arrival through the latest planned finish, including any zone turnover buffer. Turnover uses zone capacity only and must fit within the approved zone and event hours.

The pilot allows one simultaneous offer per attendee, a two-minute cooldown after decline, and up to 200 attendees per event. Each participant can pause availability or withdraw from a Spark at any time.

### API surface (illustrative contracts; final OpenAPI per feature)

POST /v1/organizations, POST /v1/events, POST /v1/events/:id/publish, POST /v1/events/:id/state, POST /v1/events/:id/zones, POST /v1/events/:id/join, GET /v1/events/:id/me, PUT /v1/events/:id/social-window, POST /v1/events/:id/crews, POST /v1/events/:id/crews/join, GET /v1/events/:id/sparks/current, POST /v1/sparks/:id/respond, POST /v1/sparks/:id/arrive, POST /v1/sparks/:id/complete, POST /v1/sparks/:id/feedback, POST /v1/sparks/:id/connection-intents, POST /v1/blocks, POST /v1/reports, GET /v1/events/:id/analytics, GET /health/live, GET /health/ready.

Use versioned DTOs, runtime schema validation, explicit error codes, pagination, per-resource RBAC, idempotency on mutations, optimistic revision checks for stale state. Do not leak existence of unauthorized objects. Socket events: spark.offered, spark.updated, window.updated, event.updated, connection.created; scoped to authorized recipient, include ID and revision; no unrelated attendees' private details. Reauthorize at reconnect and revoke on logout/removal. Mobile browsers may suspend sockets; show recoverable in-app state on return, never promise background notifications. Optional Web Push later with consent and platform-specific testing. Pilot can use foreground mode with host signage and short matching rounds as fallback.

## 6. Staging and production

Catalyst runs staging and production on paid, always-on Render services in a US region supported by all required resources and close to the initial market. Give each environment its own services, database, secrets, auth tenant, notification destination, and monitoring project. Apply the same separation to storage and Stripe modes if added.

A shared Pro workspace is suitable when only the owner can exercise production deployment and configuration rights. In that topology, explicitly block cross-environment private traffic for both environments and mark production protected. If collaborators need Render deploy access for staging, place production in an owner-only workspace. Render Developers and Contributors can trigger service deploys and rollbacks, and Blueprint updates can modify protected resources. Verify the chosen role and network boundaries in Spec 001. [Render private networking](https://render.com/docs/private-network) · [Render environment protection](https://render.com/docs/projects) · [Render roles](https://render.com/docs/team-members)

Disable external access to both databases with an empty IP allowlist and use internal endpoints. Require tester authorization for staging web and socket access, prevent public indexing, and use synthetic data. Route staging notifications to an allowlist or sink. Scope staging deploy credentials to staging services. At startup verify the runtime environment, database identity, and auth tenant identifiers and fail closed on a mismatch. [Render database access rules](https://render.com/docs/blueprint-spec#inbound-ip-rules)

### Delivery and release

- Private GitHub monorepo; feature branches → protected staging integration branch → reviewed release to protected main production record. Required PR checks and least-privilege credentials. No direct pushes except explicitly audited break-glass policy.
- CI on PR: frozen lockfile, lint, typecheck, unit/integration/E2E tests, migration validation, secret/dependency/container scans and artifact provenance. Pin action SHAs and dependencies. PR jobs have no deploy or production secrets. Do not run untrusted fork code with privileged pull_request_target.
- Build an immutable Docker image from the reviewed staging commit and push it to a private registry. Record the commit SHA, digest, migration version, test results, and SBOM. Pin the web service and worker to the same digest. The web service's pre-deploy command is the single migration entry point for the release. Apply each migration once with safe retries. Release the worker after migration succeeds. Verify both deployed revisions and run smoke, integration, browser E2E, and event concurrency tests as applicable. [Render image deployments](https://render.com/docs/deploying-an-image)
- The owner approves an exact release manifest and manually promotes the staged digest. Main records the approved release and its staged commit. Verify the source tree, manifest, and digest before deploy and serialize deployment by environment. Disable production branch-triggered deploys and automatic Blueprint sync. Restrict approval, deploys, rollbacks, and Blueprint sync to the owner. Keep production deploy credentials and hooks outside CI and AI access. Record who approved and deployed each digest along with both deploy results. GitHub reserves required deployment reviewers for public repositories on Free, Pro, and Team plans. [GitHub deployment rules](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) · [Render Blueprint sync](https://render.com/docs/infrastructure-as-code#disabling-automatic-sync)
- Add backward-compatible fields first, deploy compatible apps, and backfill idempotently. Keep the schema compatible with the previously deployed web and worker revisions throughout the rollout and rollback window. Remove fields only after that window and separate approval. Back up before risky changes and retain previous verified images in the private registry. Pause matching during unsafe transitions and schedule planned releases outside live events. After each deploy or rollback, check readiness, database access, worker heartbeats, socket reconnect, and smoke tests. If verification fails, stop the rollout and roll back by digest against the compatible schema as appropriate. [Render image rollback](https://render.com/docs/rollbacks#registry-hosted-docker-images)

### Operations and cost

Size staging below production and enable production point-in-time recovery (PITR). The proposed pilot targets are a recovery point objective (RPO) of at most 15 minutes and a recovery time objective (RTO) of at most four hours. Render excludes the most recent ten minutes from the restore picker. Validate the selected plan and measure recovery in the Spec 001 drill. [Render Postgres recovery](https://render.com/docs/postgresql-backups)

Alert on HTTP error spikes, database capacity and connection pressure, missing worker heartbeats, queue lag, failed invites, cross-tenant errors, and backup or restore failures. Provide kill switches for matching, event participation, reconnections, and notifications. Limit health responses to service status. Track cost by environment, set budget alerts at 50%, 80%, and 100%, and review monthly. The $80–200 per month planning envelope is subject to pricing for isolation, backup retention, registry, auth, monitoring, and traffic. Price both environments and obtain founder budget approval before provisioning. Defer Redis, native apps, and billing until the pilot provides a reason to revisit them.

## 7. Security, privacy and trust

Threat model before first pilot: tenant ID tampering, QR sharing, account takeover, CSRF/XSS, session replay, Socket.IO room abuse, spam, coercion, stalking, contact scraping, resource exhaustion, privilege escalation and production credential leakage. Use TLS, secure HttpOnly SameSite cookies and CSRF protection, secure guest token hashing, strict origin checks, rate limits per actor/IP/event, input validation, content security policy, MFA for privileged accounts, audit trail, least privilege and environment-isolated secrets. No PII in error logs, analytics or AI prompts. Use accessible UI and meeting options; allow reporting without waiting for an activity to finish. Staff moderation is not a replacement for venue emergency services.

Collect only display name, event membership, and preferences necessary for the guest flow. Restrict block and report metadata to authorized use and keep private connection intents hidden from organizers. Attendees can withdraw in-app access to shared contact details. Copies that attendees have already saved may persist.

### Guest reconnection and retention

- Guests can make private selections and view a mutual result while their event sessions remain valid. Calculate the 24-hour guest access period from the earlier of the scheduled event end and an actual end or cancellation. Staff revocation can end access sooner.
- A guest can carry eligible reconnection data forward by explicitly confirming a verified account upgrade before session expiry. Persistent access requires verified accounts on both sides and valid mutual consent. While either party remains a guest, access to the connection ends when that party's session expires or is revoked. Unclaimed intents involving that guest expire at the same cutoff, including intents from a registered attendee. Unused intents between registered attendees expire seven days after the event.
- Authorized staff can revoke attendance for an identified guest session or attendee account. Apply the revocation to API access, active sockets, matching eligibility, and affected Sparks. Deny later reconnects with that session or attendance. Blocks and suspensions apply to known sessions or accounts. A new anonymous session represents a new identity.
- Anonymize or delete raw event participation data 30 days after the event, subject to user-controlled connection history and documented safety or legal retention. Provide account deletion and export for registered attendees and document the guest data request process. Review retention, target-jurisdiction privacy requirements, and vendor agreements before public launch.

## 8. Quality requirements and acceptance tests

Test up to 200 attendees at a single event and 500 concurrent sessions across events with synthetic bursts of QR joins, simultaneous accepts, and mobile reconnects. Target p95 ordinary API reads under 500 ms and mutations under one second, excluding external services. Target p95 state updates within three seconds for connected clients under test load and process the eligible matching queue within ten seconds under normal capacity. Start with a 99.5% monthly availability target and prioritize event-hour monitoring.

Target WCAG 2.2 AA and test mobile Safari and Chrome, keyboard navigation, and screen readers. During a network interruption, show stale state and reconnect. Refetch the authoritative snapshot before presenting an acceptance as successful.

### Required E2E and database scenarios

- Given unapproved zone/insufficient capacity, publish or matching rejects as applicable; no invented location.
- Given two concurrent workers targeting same attendee, at most one active hold and invitation commits.
- Given concurrent reservations of a six-person zone, capacity never exceeded during overlap.
- For a ten-minute activity, test windows with just below and exactly 14½ minutes remaining when all other constraints pass. Only the latter fits the full offer and arrival allowance. Given sustained arrivals and a feasible match for the longest-waiting eligible participant or crew, the fallback prioritizes them. Record eligible wait times.
- Given a delayed expiry job or an acceptance waiting on a lock past the offer deadline, the API rejects the acceptance as expired. The holds and reservation are cleaned up once.
- Given a crew member declines, no participant is identified as the decliner; remaining eligible guests requeue without forced splitting.
- Given block between any candidate pair, they are never offered the same Spark; active conflicting offers cancelled safely.
- Given cross-tenant API or socket request, access denied and no private data leaked.
- Given an ordinary event pause, pending offers are cancelled and already-confirmed Sparks may start or finish. Given a zone closure, all unfinished Sparks in that zone are cancelled and a replacement requires fresh acceptance. Ending or cancelling the event closes windows and cancels unfinished Sparks.
- Race final acceptance against event pause, zone closure, block, and expiry. If pause, closure, or block commits first, the affected offer cannot confirm. If confirmation commits first, a later pause allows the Spark to continue, and a later closure or block cancels it. Expiry acts only on pending offers and uses the clock after locking. Verify the final state, hold and reservation counts, and outbox records against the committed transitions.
- Given worker crash after commit, durable outbox eventually delivers state; duplicate jobs cannot create duplicate matches or connections.
- Given socket reconnect/browser reload, current state matches server; no duplicate accept or phantom completion.
- Given one-sided connection interest, no recipient notification or organizer exposure. Reciprocal eligible interest creates one connection; contact detail requires explicit consent.
- Given a mutual connection with a guest, session expiry removes in-app access and expires unclaimed intents involving the guest. An explicit verified upgrade before expiry preserves eligible access when both participants have verified accounts and valid mutual consent. Separate consent still governs specific contact details.
- Given staff revocation, the identified attendance loses API and socket access immediately, attempts to reconnect fail, and affected offers and matches follow the cancellation rules.
- Given a staging notification or payment path, messages go to the allowlist or sink and payment paths use test mode if enabled. Verify database, auth, and release boundaries through the Spec 001 checks.
- Given report or account deletion, relevant privileges and data retention rules are applied, with auditable exceptions.

## 9. AI-assisted spec-driven development contract

This section is the proposed policy for future AGENTS.md/CONSTITUTION.md, not a generated implementation plan. Every task maps to an approved requirement ID. No implementation before design and feature spec approval. Agent must read relevant specs and ADRs, inspect existing code, identify conflicts, propose changes rather than silently changing scope. Every feature spec contains spec.md, acceptance.md, plan.md, tasks.md, applicable data-model.md and contracts/, and migration/security/observability notes. Requirement spec states user stories, constraints, failure paths, measurable acceptance; plan states module design, trade-offs and data contracts; tasks are independently testable, with dependencies and explicit verification commands.

Workflow: clarify → approve spec → create plan → approve consequential decisions → create feature branch/worktree → write failing tests → implement minimal change → run tests and review → PR → merge to staging → deploy and verify → explicit owner promotion. Do not mark work done without recorded command results; report failures/skips and uncertainty. No unexplained dependency upgrades, speculative services, disabling tests, hard-coded secrets, production data copies, bypassing RBAC, destructive migrations or external side effects without approval. Never self-authorize production deployment, alter release policies to bypass review, access production secrets or run arbitrary production queries. Agent must document decisions and update contracts/tests when behavior changes. Changes to scope, authentication, billing, data retention, external providers, security invariants and infrastructure costs require explicit founder approval.

Definition of done: approved requirements mapped to code/tests; unit/integration/E2E as applicable; lint/typecheck; migration reviewed and validated; security/accessibility reviewed; API/docs updated; no secrets; CI passes; staging smoke and failure-path results recorded; release notes and rollback procedure ready. Production acceptance is separate and owner-controlled.

## 10. Feature sequence

| Spec | Scope | Dependency |
| --- | --- | --- |
| 001 | Foundation, local dev, CI, environment isolation, deployment and recovery proof | Approved design |
| 002 | Identity, guest sessions, RBAC, organizations | 001 |
| 003 | Event lifecycle, check-in, QR links | 002 |
| 004 | Zones, resources, activity library | 003 |
| 005 | Presence, Social Windows, crew consent | 003–004 |
| 006 | Matching, holds, capacity, job queue | 004–005 |
| 007 | Spark lifecycle, live updates, arrival and completion | 006 |
| 008 | Safety, reporting, block enforcement, admin controls | Start with 002; complete before pilot; block invariants in 006 |
| 009 | Mutual reconnection, feedback and retention controls | 007–008 |
| 010 | Organizer aggregate analytics and full pilot load, restore, and security rehearsal | 007–009 |
| Later | Billing, persistent community features, event discovery, notifications expansion | Pilot evidence and approval |

### Spec 001 acceptance checks

Record the selected configuration, test results, and release evidence in Spec 001. Use synthetic staging data for deployment and recovery drills.

1. **Provider fit and cost.** Verify that the proposed auth provider supports separate staging and production tenants, privileged-user MFA, exportability, and the verified guest upgrade flow. Evaluate the job queue against the selected PostgreSQL and Prisma versions. Demonstrate rollback and retry behavior at the transactional outbox boundary before adopting the queue library. Use current provider pricing to estimate fixed and usage-based costs for both environments. Obtain founder approval of provider choices and budget before provisioning persistent resources.
2. **Environment isolation.** Verify that staging cannot reach the production database over the private network or public endpoint. Confirm that staging credentials cannot authenticate to or administer the production auth tenant and that production rejects staging-issued tokens. Confirm that startup rejects mismatched database or auth settings. Exercise the staging tester gate with authorized and unauthorized browser and socket sessions.
3. **Owner-only production control.** Use a staging-only principal to verify denial of production deploy, rollback, and Blueprint sync, including the dashboard and credentials used by automation. Verify that production deploy hooks and credentials are owner-controlled and outside CI, and that production branch-triggered deploys and automatic Blueprint sync are disabled. Rehearse owner approval of the exact staging release manifest. Reject an unverified or mismatched digest and require separate owner approval for the first production release.
4. **Immutable deploy and migration.** Deploy one recorded digest to the staging web service and worker. Apply the migration through the web service's pre-deploy entry point, verify that a safe retry leaves the schema consistent, and check that a failed migration stops the rollout. Confirm both service revisions and complete readiness, worker heartbeat, browser, and socket smoke checks. Use the verified staging digest for production promotion.
5. **Application rollback and database recovery.** Roll both staging services back to a retained, verified registry digest on a compatible schema. Use point-in-time recovery to restore synthetic data to a temporary database in staging. Compare restored writes with known pre-failure writes, cut over both services, and check readiness, worker heartbeat, and outbox reconciliation. Measure the age of the latest restored writes at the simulated failure and elapsed time through healthy cutover. The pilot targets are an RPO of at most 15 minutes and an RTO of at most four hours. Record any shortfall for resolution before pilot acceptance.

### Pilot release and measurement

Release the pilot after the core flow and safety controls pass acceptance. Pilot with consenting adult attendees and organizer staff. Measure check-in conversion, invitation acceptance, attended and completed Sparks, positive feedback with response denominators, unique mutual connections, repeat participation, incidents, and organizer willingness to pay. Test the hypotheses of at least 40% check-in, 50% invitation acceptance, 60% attendance for confirmed invitations, and 75% positive survey respondents. Track sample sizes and compare with a reasonable baseline. Product-market fit claims require evidence from real events.

## 11. Feature spec approval

The founder approved [Spec 001 Foundation](../../specs/001-foundation/spec.md) on 2026-11-25. Provider choices and pricing require separate approval before provisioning. Detailed API schemas and implementation tasks belong to the relevant feature specs.

## References

- [Render roles and permissions](https://render.com/docs/team-members)
- [Render projects and environments](https://render.com/docs/projects)
- [Render private networks](https://render.com/docs/private-network)
- [Render plan capabilities](https://render.com/docs/platform-features-by-plan)
- [Render prebuilt image deployment](https://render.com/docs/deploying-an-image)
- [Render rollback behavior](https://render.com/docs/rollbacks)
- [Render WebSocket reconnect behavior](https://render.com/docs/websocket)
- [Render PostgreSQL backups](https://render.com/docs/postgresql-backups)
- [Render Blueprints](https://render.com/docs/blueprint-spec)
- [Render Blueprint sync settings](https://render.com/docs/infrastructure-as-code#disabling-automatic-sync)
- [Render pricing](https://render.com/pricing)
- [GitHub deployment environment limitations](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [PostgreSQL locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- [PostgreSQL clock semantics](https://www.postgresql.org/docs/current/functions-datetime.html#FUNCTIONS-DATETIME-CURRENT)
