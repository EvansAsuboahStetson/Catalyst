# Spec 003 acceptance criteria

Use the verified local Foundation, Spec 002 demo identity, and a disposable local PostgreSQL database. Exercise the organizer and guest flows in separate browser contexts with synthetic data.

## Walkthrough for review

1. Open Catalyst locally. Choose **Organizer** and **Sign in as demo organizer**. Open the seeded demo organization and select **New event**.
2. Enter a title or use **Use demo values**. Approve the public meeting point, enable the conversation activity, and save the draft. Verify it appears in the organization's event list.
3. Click **Publish**, then **Open check-in**. Issue a guest link. Copy the link to a private browser window on the same computer.
4. As the guest, enter a display name, complete attestation and consent, and click **Join and check in**. See **Checked in** and the correct event title.
5. Reload the guest page. It shows the same check-in. Refresh the organizer's event detail and verify the count increased by one.

## Acceptance scenarios

| Check | Requirement | Scenario and expected result |
| --- | --- | --- |
| AC-003-01 | EVT-01, EVT-02, EVT-03, ATT-01, ATT-02 | Complete the entire walkthrough on the local stack. Organizer and guest succeed without external identity, email, or hosted resources. The guest credential alone cannot access organizer functions and availability remains closed. |
| AC-003-02 | EVT-01, ZON-01, ACT-01, ACT-02 | Reject publication with invalid dates or time zone, an unapproved meeting point, or an absent or incompatible activity. Report the selected template's requirements when it does not fit. Valid draft settings publish. Test UTC conversion and reject ambiguous wall-clock inputs unless an explicit offset resolves them. |
| AC-003-03 | EVT-02, ATT-01 | Check-in is available only in `LIVE` during the scheduled interval. Invites cannot enroll new guests before open, while paused, at or after scheduled end, or after end or cancellation. Resume works before scheduled end. Invalid transitions and stale revisions leave the event unchanged. |
| AC-003-04 | EVT-03 | Issue a link and QR and verify the QR encodes the same canonical URL. Test relative expiry with a skewed browser clock. After a lost issuance response, retry with the same key, confirm the invitation ID is unchanged, and offer an explicit rotation for a new link. Optional entry code gates check-in. Expired, revoked, or rotated credentials fail. A replacement works and existing check-ins persist. |
| AC-003-05 | ATT-01, ATT-02 | Preview alone creates no attendance. Reject unchecked attestation, absent or stale policy consent, a bad code, and a wrong-event session before creating attendance. Verify that the worker prunes expired preview sessions and preserves unexpired previews and sessions linked to attendance. Guests see only their own record. A valid check-in remains independent of Social Windows. |
| AC-003-06 | EVT-02, EVT-03, ATT-01 | Race two distinct sessions for the final seat with the event capacity as the lower cap, then with the meeting-point capacity as the lower cap. Exactly one final-seat check-in commits in each case. Race a join with pause and invite rotation in separate fixtures. The join and status or credential transition follow commit order. Counts and sessions stay consistent. |
| AC-003-07 | ATT-01, IDN-04 | Drop the first successful join response after commit and retry with the same pending-cookie value and idempotency key. The retry confirms the original record with one attendance and one seat. Reusing a key with different input or joining after session revocation fails. |
| AC-003-08 | EVT-01, EVT-02, EVT-03, IDN-03 | A different organization's owner, an unassigned staff member, and a guest cannot read the organizer event or mutate it. Staff granted a specific operation can perform only that operation. ID swaps reveal no unauthorized event or attendance details. |
| AC-003-09 | ATT-01, SAF-01 boundary, IDN-04 | Revoke an attendance through the authorized organizer operation. The guest credential fails the API and event socket authorization checks and its seat is released once. Verify the post-event access cutoff with a test clock and confirm a revoked invitation alone leaves an active guest session valid. |
| AC-003-10 | EVT-03, ATT-01, SAF-02 | Exercise keyboard and small-screen use, clear error focus, and readable copy-link fallback. After five failed code attempts in five minutes on the same event and client or pending session, the next attempt returns `429`. Verify that raw invitations, codes, session tokens, and guest names are absent from request logs. |

Record browser and database evidence for the local scope. Keep staged release, managed identity, and production verification in their respective approval workflows.
