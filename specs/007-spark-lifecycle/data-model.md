# Spec 007 data and transaction design

## Existing records to extend

Use [the matching migration](../../packages/database/prisma/migrations/20261128030000_matching_offers/migration.sql) and [Prisma schema](../../packages/database/prisma/schema.prisma) as the starting point. Keep the existing offer ID, event scope, template version, crew version, invitation rows, and live hold and reservation tables.

- `matching_offer` needs the new states plus nullable `confirmed_at`, `arrival_deadline`, `started_at`, `finish_deadline`, `terminal_at`, and a shared event group code. Store the assigned zone identifier independently of the releasable reservation if terminal audit needs it. Use a composite event-scoped foreign key.
- `matching_invitation` keeps `accepted_at` and adds separate `arrived_at` and `completed_at` timestamps. The invitation identifies the participant. Acceptance carries no arrival information.
- `matching_outbox` keeps its event, offer, and revision identity. Persist an outbox record with each shared transition. Treat delivery as at-least-once.
- Add indexes for unfinished activities due by arrival or finish deadline. Add checks for timestamp ordering as appropriate to each state. Grant only the new columns the existing runtime role needs to write. Keep grants, the migration, and Prisma schema aligned.

Use an additive migration. A pre-upgrade `CONFIRMED` offer with null arrival metadata remains recognizable and follows Spec 006 cleanup. Existing terminal offers remain historical. Never backfill attendance, start time, or completion. New confirmations must populate their lifecycle metadata atomically. Run migration replay twice on a disposable fixture and include active legacy records in the test.

## Locking and revision behavior

1. Authenticate and establish guest or organizer scope using the same entry points as the existing actions. Lock the event the same way as offer responses and event changes. Maintain the current lock order.
2. Verify request scope and replay an already committed mutation before checking its expected revision. Read the database wall clock after acquiring the relevant lock. Reconcile deadlines and eligibility with the same locked transaction.
3. Record personal progress once per person and phase. Keep the shared revision stable on first arrival and first completion so the other guest can submit from the same snapshot. Increment it on shared transitions and publish its outbox entry in the transaction. Two clients completing in parallel must produce one shared completion.
4. Make reads and guest mutations return canonical state even when the worker is late. If a write decides that a phase expired, commit the terminal update before returning its error or terminal response. A retry with a different idempotency key must still avoid a second state change.
5. Release both holds and the active reservation in the transaction that commits `COMPLETED`, `ABANDONED`, or `CANCELLED`. A repeat sweep sees terminal state and makes no changes. Keep arrival and completion evidence distinct from the reservation.

## Worker and invalidation

Extend [the existing sweep](../../apps/api/src/check-in/matching-queue.ts) and [offer reconciliation](../../apps/api/src/check-in/matching-responses.ts). Continue processing due active activities even if the event is no longer a candidate for a new offer. Extend crew, Social Window, attendance, block, zone, and event changes to reconcile unfinished activities where they alter eligibility. The current candidate helper requires the event to be live. Continuation needs a check that also permits an ordinary event pause, as specified in the architecture.

Audit every query that treats only `CONFIRMED` offers as consuming eligibility, holding capacity, or needing cleanup. Keep the same crew version from immediately rematching after it confirms an activity, including after a later terminal state. Preserve reservation overlap accounting while an activity is in progress. Add no new retention or production configuration policy in this slice.
