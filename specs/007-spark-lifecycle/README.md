# Spec 007 agent handoff

**Status** — Approved for implementation by the founder on 2026-11-29. Spec 006 already creates and confirms the offer. Spec 007 takes the same two-person crew from confirmation through arrival, a shared prompt, and completion or cancellation.

## Read in this order

1. [Product spec and lifecycle](spec.md)
2. [API contract](contracts/guest-and-organizer-api.md)
3. [Data and transaction design](data-model.md)
4. [Acceptance tests](acceptance.md)
5. [Implementation sequence and staging walkthrough](plan.md)
6. [Implementation tasks](tasks.md)
7. [Verification record](verification.md)

## Source of truth

- [Repository instructions](../../AGENTS.md), [Constitution](../../CONSTITUTION.md), and [approved Catalyst architecture](../../docs/architecture/catalyst-design.md)
- [Spec 006 behavior](../006-activity-matching/spec.md), [acceptance checks](../006-activity-matching/acceptance.md), and [verification evidence](../006-activity-matching/verification.md)
- [Local development and test setup](../../README.md), [package scripts](../../package.json), and [Foundation PR workflow](../../.github/workflows/foundation-pr.yml)

## Code map

| Need | Existing entry point |
| --- | --- |
| Guest identity, status, CSRF, idempotency, and offer responses | [guest.ts](../../apps/api/src/check-in/guest.ts), [http.ts](../../apps/api/src/check-in/http.ts), [routes.ts](../../apps/api/src/check-in/routes.ts) |
| Offer state, release, and reconciliation | [matching-responses.ts](../../apps/api/src/check-in/matching-responses.ts) |
| Offer creation, eligibility, and timing | [matching-offers.ts](../../apps/api/src/check-in/matching-offers.ts), [matching-eligibility.ts](../../apps/api/src/check-in/matching-eligibility.ts), [matching-timing.ts](../../apps/api/src/check-in/matching-timing.ts) |
| Sweeps, retries, and startup | [matching-queue.ts](../../apps/api/src/check-in/matching-queue.ts), [main.ts](../../apps/api/src/main.ts) |
| Event, crew, and availability changes | [events.ts](../../apps/api/src/check-in/events.ts), [crews.ts](../../apps/api/src/check-in/crews.ts), [social-window.ts](../../apps/api/src/check-in/social-window.ts) |
| Runtime schema, SQL grants, and outbox | [Prisma schema](../../packages/database/prisma/schema.prisma), [offer migration](../../packages/database/prisma/migrations/20261128030000_matching_offers/migration.sql), [outbox migration](../../packages/database/prisma/migrations/20261128040000_matching_outbox/migration.sql) |
| Current guest page and API types | [guest.tsx](../../apps/web/src/guest.tsx), [demo-api.ts](../../apps/web/src/demo-api.ts) |
| Test fixtures and walkthrough | [demo integration suite](../../test/integration/demo.test.ts), [matching database integration suite](../../test/integration/matching-database.test.ts), [two-browser walkthrough](../../test/e2e/demo.spec.ts), [hosted check-in tests](../../test/integration/hosted-check-in.test.ts), [queue provider proof](../../test/provider/queue.test.ts) |

## Copy into a new agent chat

> Implement Spec 007 for the two-person Conversation starter in local and synthetic staging environments. Read `AGENTS.md` and `specs/007-spark-lifecycle/README.md`, then read every linked Spec 007 file and reconcile it with the approved architecture. Start a feature branch from the latest `origin/staging`. Preserve existing Spec 006 behavior and trace the existing event lock, mutation replay, and cleanup paths before editing. Implement the migration, server lifecycle, guest flow, and worker recovery. Cover the requirements and acceptance IDs, verify with disposable local data, record the commands and outcomes in `specs/007-spark-lifecycle/verification.md`, and open a reviewed PR into `staging`. Surface consequential decisions covered by `AGENTS.md` before expanding scope. Leave the production release to the owner.
