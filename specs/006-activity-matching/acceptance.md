# Spec 006 acceptance checks

| Check | Requirements | Expected evidence |
| --- | --- | --- |
| AC-006-01 | MAT-01, WIN-01, CREW-02, ACT-01 | Two checked-in, present members with independent consent and open windows receive the same Conversation starter offer in a compatible approved zone. Exactly 9½ minutes fits the activity timing and less does not. An unlocked crew, missing consent, inaccessible route, conflicting block, or insufficient time or capacity prevents an offer. |
| AC-006-02 | MAT-02 | Duplicate or concurrent matcher runs create one offer with two holds and one reservation. A single remaining space cannot fit the crew. Both provisional and confirmed reservations count across overlapping time ranges. |
| AC-006-03 | MAT-01, MAT-02 | First acceptance remains pending and the second confirms. Retry returns the committed result. An acceptance delayed behind a lock past the deadline fails. Another session or event cannot read or respond to the offer. |
| AC-006-04 | MAT-02, EVT-02, CREW-02 | Decline, expiry, event pause, zone closure, attendance revocation, window pause, or lost crew eligibility releases pending capacity once and uses neutral guest copy. Test final acceptance racing invalidation and verify the committed ordering. |
| AC-006-05 | MAT-02 | Restart and repeat queue delivery. Recover expired holds and undispatched work without duplicate invitations, reservations, or release. |
| AC-006-06 | MAT-01, MAT-02, ACT-01, WIN-01, CREW-02 | With Conversation starter disabled, a two-person consenting crew gets Table trivia at a compatible table area. A missing table or less than 14½ minutes prevents a trivia offer. Both guests accept and arrive independently, see the same trivia questions, and complete through the existing flow. |
