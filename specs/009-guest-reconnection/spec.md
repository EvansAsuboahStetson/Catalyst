# Spec 009 — Guest reconnection, feedback, and retention

The founder approved the guest-only first release on 2026-11-29. This slice implements private mutual selection under CON-01, optional feedback under SPK-04, and the revocation and retention rules under SAF-01 and §7 of the [approved architecture](../../docs/architecture/catalyst-design.md).

## Requirements

| ID | Behavior |
| --- | --- |
| CON-009-01 | A checked-in guest with a valid event session can choose a peer from a completed activity in which both guests arrived and marked done. Record each direction independently. Incomplete, cancelled, expired, and unrelated activities grant no eligibility. |
| CON-009-02 | A guest may undo their choice. Show “You both chose to reconnect” only while both choices and both guest sessions are valid. A guest can see their own choice. Organizers and other guests cannot see private choices or mutual results. |
| SPK-009-01 | A guest who completed the activity can optionally answer “Would you do an activity like this again?” once per activity with Yes or No. Feedback can be submitted independently of reconnection, and guests can skip it. |
| SAF-009-01 | A block in either direction clears both reconnection choices and removes the mutual result on the next read. Choices submitted during a block cannot carry past an unblock. Both guests must opt in again after all blocks between them are removed. Attendance revocation also removes the mutual result. A revoked caller loses access. Serialize selection changes with existing event safety changes. Guest Safety controls continue to follow Spec 008. |
| RET-009-01 | End guest access at the earlier of guest credential expiry and 24 hours after the earlier of scheduled event end and actual end or cancellation. A mutual result requires access for both guests. Expire guest reconnection choices at the same cutoff and remove raw feedback within 30 days of effective event end under the architecture’s retention rules. |

## Guest experience

Show finished activities through a dedicated post-activity section so reconnection and feedback remain available after the short activity-result card clears. Show peer display names within the completed activity. Provide a private choice control and a neutral acknowledgement for saving or withdrawing it. A participant who has made a choice sees the same response whether the peer has declined, has yet to choose, or is unavailable. A guest who sees a mutual result can withdraw their own choice.

The approved first release shows the mutual result in the event guest view. Verified account upgrades, persistent or cross-event connections, contact sharing, and organizer aggregate feedback belong to follow-up slices.
