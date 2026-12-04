# Spec 009 acceptance

| ID | Requirements | Check |
| --- | --- | --- |
| AC-009-01 | CON-009-01 | Verify that only participants who both arrived and marked done in a completed activity can make a selection. Exercise a no-show, an unfinished or cancelled activity, a nonparticipant, and a different event. |
| AC-009-02 | CON-009-02 | Guest A chooses Guest B. B receives no indication of A’s choice. B then chooses A and both see the mutual result. Withdraw either choice and verify the result clears for both. |
| AC-009-03 | CON-009-02 | Retry the same write and race writes from both guests. Verify one stored choice per direction and one mutual result. Neither an organizer nor another attendee can read the pair’s choices. |
| AC-009-04 | SPK-009-01 | Skip feedback and still complete reconnection. In another run submit feedback without reconnecting. Retry submission and verify one response for that participant and activity. |
| AC-009-05 | SAF-009-01 | Block in either direction after a mutual result, then check both guest views. Submit choices while blocked and then unblock. Verify the mutual result stays hidden until both guests make fresh choices. Retrying an old choice or an unblock must preserve the current state. Repeat the result-removal check with organizer revocation. Verify the result disappears and the remaining guest receives no identifying explanation. |
| AC-009-06 | RET-009-01 | Exercise session expiry and scheduled versus actual end using a controlled clock. Verify access closes at the cutoff, including when only one guest’s session expires. Run cleanup on disposable data and confirm expired records are removed on the approved schedule. |
| AC-009-07 | CON-009-01–02, SPK-009-01 | In two separate browsers, complete an activity, verify choices stay private until mutual, submit optional feedback, and verify the completed activity remains available after the activity card clears. |
