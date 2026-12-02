# Spec 007 — Activity arrival and completion

## User outcome

After both guests accept a Conversation starter, they can find the meeting area, report that they arrived, start together, and finish the activity. If a guest never arrives, withdraws, or cannot continue, Catalyst closes the activity and releases its reserved spaces.

This first slice uses the same locked two-person crew, five-minute template, staging queue, and guest sessions as [Spec 006](../006-activity-matching/spec.md). The quorum is both guests.

## Requirements

| ID | Behavior |
| --- | --- |
| SPK-01 | Preserve the offer and independent acceptance rules. After the final acceptance commits, show the confirmed area, directions, shared group code, and arrival deadline to both invited guests. |
| SPK-02 | Each guest reports their own arrival with **I’m here**. Store actual attendance separately from acceptance. A group code helps the guests find each other. It grants no access and proves no physical presence. |
| SPK-03 | Start automatically once both guests have reported arrival and the crew, zone, reservation, event, and time checks still pass. Both guests see the curated Conversation starter prompt and the same finish deadline. Provide a way for a guest to leave and an authorized organizer to cancel. |
| SPK-04 | After starting, each guest can mark themselves done. Record completion only after both report done. Close unfinished activities on deadline or invalidation, and release the reservation and holds once. Display neutral status messages without identifying a guest who withdrew, was removed, or blocked someone. |
| MAT-02 | Keep the existing reservation and exclusive guest holds from acceptance until the committed terminal transition. Use the existing event lock, revision checks, mutation replay, outbox, and durable queue. |
| EVT-02, CREW-02, SAF-01 | Keep existing event, crew, and safety rules. Reject unauthorized actions and cancel or abandon affected activities when the participating crew loses eligibility. |

## Lifecycle

| From | Trigger | To |
| --- | --- | --- |
| OFFERED | Both accept and Spec 006 revalidation passes | CONFIRMED |
| OFFERED | Deadline, decline, or invalidation | EXPIRED or CANCELLED under Spec 006 |
| CONFIRMED | First guest arrives | CONFIRMED, with that guest’s arrival recorded |
| CONFIRMED | Both arrive before cutoff and start checks pass | IN_PROGRESS |
| CONFIRMED | Arrival deadline passes with fewer than two arrivals | ABANDONED |
| IN_PROGRESS | First guest marks done | IN_PROGRESS, with that guest’s completion recorded |
| IN_PROGRESS | Both mark done before cutoff | COMPLETED |
| IN_PROGRESS | Finish deadline passes without both reports | ABANDONED |
| CONFIRMED or IN_PROGRESS | Guest withdraws or loses eligibility, assigned area closes, event ends or is cancelled, or authorized organizer cancels | CANCELLED |
| Terminal | Retry or delayed job | Same committed result where replay applies. No second release or lifecycle transition. |

An ordinary event pause cancels pending offers. Confirmed activities can still start, and activities in progress can still finish, while eligibility and deadlines hold. Suspending a template prevents new offers and cancels pending offers for that template. Confirmed and in-progress activities can continue. Zone closure and event end or cancellation stop all unfinished activities. Attendance revocation, a conflicting block, loss of crew consent or intact membership, and a closed, paused, or expired participating Social Window must be reconciled using the affected activity's current state. A replacement requires a fresh offer and independently recorded acceptances.

## Timing and guest experience

- Keep the existing 90-second offer deadline. Start the three-minute arrival allowance at the final acceptance's committed database timestamp.
- The arrival deadline is the earlier of confirmation plus three minutes and the latest start that fits the full activity inside the reservation. Revalidate current event, area, guest-session, and Social Window cutoffs before starting. An arrival at the deadline is late.
- The finish deadline is the earlier of start plus the template duration and the effective reservation cutoff. The activity can finish early once both guests report done. At the deadline, an unfinished activity is abandoned. The database clock after locking decides the boundary.
- Show **Waiting for your crew to arrive.** after the first arrival and **Waiting for your crew to finish.** after the first completion. Keep the guest’s own submission visible on reload. At confirmation show the area, directions, and group code. At start show one curated prompt, such as “What brought you here today?”
- API state is authoritative. Reuse visible-page polling for the first slice, refresh on returning to the page, and preserve monotonic revisions. Any push transport added later is a signal to refetch canonical state.

## Scope decisions for the handoff

This slice uses self-reported arrival, automatic start, early completion, and the existing polling transport. Confirmation consumes the current crew version for this slice. Completion, abandonment, or cancellation releases capacity while the same crew version remains ineligible for another offer. A new eligible crew version can receive a fresh offer. Optional feedback and connections follow Spec 009. QR arrival, a staff completion override, wider activity types, a dedicated organizer live view, and new retention policies require separate scope decisions. Use existing safety and attendance controls while the report workflow follows Spec 008. Confirm any consequential scope, auth, security, retention, provider, or cost decisions under the [repository instructions](../../AGENTS.md).
