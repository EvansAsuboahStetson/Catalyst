# Spec 006 — Activity matching

## First slice: two-person crew

The founder approved the two-guest walkthrough. This slice applies MAT-01 and MAT-02 from the approved architecture to a locked two-person crew in a live synthetic staging event. It carries forward WIN-01, CREW-02, ACT-01, EVT-02, and the architecture’s block and attendance-revocation invariants.

- Match only a checked-in, present crew whose two members have independently consented and have open Social Windows. Keep the crew together. Budget 90 seconds for the offer, up to three minutes for arrival, and the selected template’s full duration. Check the earliest window expiry, event end, zone closing time, accessible travel, resources, and two spaces across the reservation interval, with no turnover buffer configured in this staging slice.
- In one event-scoped transaction, create the offer, invitations, one exclusive hold per guest, and the provisional zone reservation. Count confirmed and provisional reservations against capacity. Persist the outbox record with the state change.
- Show each guest the shared activity offer with a private, independent response. Confirm only after both accept and the server revalidates eligibility and reservation under the same locking protocol. Check the database wall clock after locking and reject an acceptance at or after the deadline.
- Decline, expiry, or invalidation cancels the pending offer and releases both holds and the reservation once. Requeue eligible participants subject to the approved cooldown policy, with a two-minute cooldown after a decline or from the deadline of an expired offer. Use neutral guest-facing copy.
- Coalesce event work and recover pending work and expired holds after a restart. Queue delivery can repeat. Database state is authoritative. The queue provider decision is tracked separately in the foundation provider record.

Solo matching and fairness under sustained load follow this slice. Arrival, activity progress, and completion belong to Spec 007. The current crew cap and consent-reset behavior apply.

## Two-person Table trivia

The founder approved Table trivia for the same two-person matching flow (MAT-01, MAT-02, ACT-01, WIN-01, CREW-02). An organizer can enable Table trivia while Conversation starter is disabled. Trivia requires an approved activity area with a confirmed accessible route, a table, two available spaces, and 14½ minutes for the offer, arrival, and ten-minute activity. Conversation starter still requires 9½ minutes. When both are eligible, try the shorter activity first and use stable crew and zone ordering within each template. Skip disabled, suspended, or incompatible activities.

Persist the selected template version on the existing offer. Revalidate the offer against that template before confirmation. Suspending trivia cancels its pending offers. Confirmed or in-progress trivia continues under Spec 007 eligibility and deadline rules. Once both guests arrive, show both guests the same curated questions and answers. Both guests finish through the existing completion flow.

## Approved route and block checks

The founder approved these additions on 2026-11-28 (MAT-01, SAF-01, AC-006-01).

- Organizers adding an activity area record estimated travel time and whether the route from check-in is step-free. New route answers qualify only when the route is explicitly step-free and the estimate is three minutes or less. Existing route confirmations carry forward. Organizers with event edit permission can confirm an approved, open activity zone after publishing, including while the event is live. Matching requires a confirmed route for the zone.
- A private event-scoped block between two checked-in guests excludes their pair in either direction. A block leaves crew membership intact. Block data stays out of guest-facing responses.

## Staging behavior and open decisions

- The staging API and local demo host the consumer on the existing database. An API restart interrupts matching until the next startup sweep. Set `CATALYST_STAGING_MATCHING=0` to suspend that consumer. Startup logs report whether the queue is enabled. Production matching requires a separate release decision.
- Each job creates at most one offer. A confirmed activity consumes eligibility for that crew version. An organizer may opt in to using the check-in spot for activities while the event is a draft and confirm accessible seating and room for two. Catalyst creates a linked whole-event activity area at the same spot and uses the usual reservation checks. The current offer timing still reserves three minutes for arrival.
- The outbox durably wakes the matcher. The guest screen polls for current state. Published rows are retained under the current implementation. A retention period and notification delivery belong to a follow-up decision.
- Before expanding beyond the staging walkthrough, confirm the production worker rollout, rematching after completion, turnover policy, throughput and fairness requirements, and outbox retention.
