# Spec 004 acceptance checks

**Approved by founder on November 27, 2026**

| Check | Requirements | Expected evidence |
| --- | --- | --- |
| AC-004-01 | ZON-01 | Create two zones with different hours, capacities, accessibility descriptions, and resources. Reload the organizer view and confirm the saved settings. Reject invalid capacity and operating hours and verify the previous configuration persists. Move the draft to a non-overlapping day and verify open zones shift with it while closed zones retain their previous hours. Extend the start without changing the end and verify zone hours stay fixed. |
| AC-004-02 | ZON-01, ACT-01, EVT-01 | Reject publication when all zone and activity pairs fail approval, capacity, resources, or overlapping duration. Publish after configuring a compatible pair. Exercise exact capacity and duration boundaries. |
| AC-004-03 | ACT-01, ACT-02 | Display curated activity metadata. Enable an eligible template and verify its persisted selection. Disable it in draft, then verify selection changes are rejected after publication. Suspend and resume an enabled activity and verify its state. Reject suspension of an unselected activity and selection of an unknown template. |
| AC-004-04 | ZON-02, ACT-02 | Authorized event staff can close a zone or suspend an activity and observe the eligibility change on the next read. Deny guest, revoked staff, and other-organization requests and verify state remains intact. |
| AC-004-05 | EVT-01, ZON-01, ACT-01 | Replay migration with existing draft and published events. Verify their meeting point, activity selection, admission cap, invite, guest check-in, reload, and organizer count continue working. Verify additional zones leave the admission cap intact. |

Run the documented lint, typecheck, build, migration replay, and `pnpm test:local` checks during implementation. Record local and CI results and verify the reviewed staging candidate with synthetic fixtures.
