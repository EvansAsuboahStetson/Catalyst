# Spec 010 — Organizer analytics and pilot rehearsal

Approved organizer access follows existing event-read permissions. Under ANA-01, show event-level counts for recorded join sessions, unique check-ins, revoked check-ins, offers, confirmations, activities that reached arrival quorum, and completions. Check-ins count attendance records including revoked check-ins. Count join sessions once each. An expired unused session may be pruned, so label the count “Recorded join sessions” and explain that it measures retained sessions. Count activity milestones by persisted timestamps and completion state. Feedback shows Yes out of responses and responses out of eligible activity participants. A participant completing two activities has two opportunities to respond. Return aggregate counts only.

## Acceptance

- AC-010-01 — Owners and assigned event readers can view the summary. Guests, unassigned staff, and other organizations cannot.
- AC-010-02 — Verify distinct counts for join sessions and check-ins, confirmed activities without arrival quorum, arrivals without completion, and completed activities. Verify a revoked check-in remains in the unique total and increments the revoked count. Preserve prior milestone counts when an offer later closes.
- AC-010-03 — Show feedback totals and denominators, including zero responses. Expose neither personal answers nor reconnection choices.
- AC-010-04 — Run the synthetic load, recovery, and security rehearsal and record measured outcomes and unmet targets before pilot sign-off.

## API

`GET /v1/events/:id/analytics` requires an authenticated organizer with event-read permission. It returns integer counts in `joinSessions`, `uniqueCheckIns`, `revokedCheckIns`, `offered`, `confirmed`, `arrived`, `completed`, `feedbackResponses`, `feedbackYes`, and `feedbackEligible`. A missing organizer session returns 401. An event outside the caller’s grants returns 404.

## Activity matching diagnostics

Under ANA-01 and MAT-02, Event summary offers an on-demand check of current activity matching. `GET /v1/events/:id/matching-diagnostics` uses the same event-read grants as analytics. It returns the event's matching state and aggregate counts of otherwise eligible two-person crews by the first applicable condition: ready for an offer, too little time remaining, no compatible area, or no available capacity. Time includes the response and arrival windows, the activity, and the event and guest-session cutoffs. Counts are a snapshot and can change as offers and reservations are committed. Each ready crew fits individually given existing reservations. Multiple ready crews may be competing for the same available seats. The organizer view shows when it received the snapshot.

- AC-010-05 — Verify the snapshot reports available matches, insufficient remaining time, missing compatible areas, and full areas. Deny guests and organizers without event-read grants. Return no crew IDs, guest details, or individual safety or decline reasons.
