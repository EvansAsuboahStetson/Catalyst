# Spec 003 Event setup and guest check-in

**Approved · Implemented locally**

At `http://127.0.0.1:3000`, an organizer can create an event, publish it, open check-in, and copy its guest link. In a private window on the same computer, a guest can open that link, consent, and check in. The organizer can see the resulting count. This builds on the local organizer and guest-session boundary in [Spec 002](../002-identity/spec.md) and uses the existing Compose stack.

## Requirements

| Design ID | Local behavior |
| --- | --- |
| EVT-01 | Create and edit an event draft with title, category, IANA time zone, start and end, and capacity. Collect approval of one public meeting point and selection of one eligible built-in activity before publishing. |
| EVT-02 | Support publish, open check-in, pause, resume, end, and cancel through authorized organizer operations. Verify state, schedule, and revision on the server. |
| EVT-03 | Issue an expiring link and locally generated QR code, optionally require an entry code, and support rotation and revocation. A valid link permits a join attempt. |
| ATT-01 | Let a guest submit a display name, 18+ self-attestation, and explicit policy consent. Create one guest attendance and session through a single protected check-in operation. |
| ATT-02 | Present check-in as self-reported event presence. Opening the link and checking in each leave availability closed. |
| ZON-01, ACT-01, ACT-02 | Provide the minimum approved meeting point and curated activity setup needed for publishing. Spec 004 builds on these records for broader venue and activity management. |

## Organizer flow

Enter **Organizer** from the local app, sign in as the demo organizer, and select the seeded organization. The **New event** form allows manual entry and offers **Use demo values** for a schedule that is currently openable. Save the draft, publish, and explicitly select **Open check-in**. The event details show its state and checked-in count. The organizer can copy a new guest link or see its QR.

For this slice, the organizer approves one publicly accessible meeting point with a name, directions, capacity, and accessibility information. Its hours follow the event schedule. The organizer enables a built-in five-minute conversation activity for at least two attendees, with a seated option and no equipment dependency. Publish requires the activity to fit the event duration and the approved meeting point and event capacities. This minimum setup is proposed for review because the [approved design](../../docs/architecture/catalyst-design.md) requires a usable zone and eligible activity at publication.

Use the approved `DRAFT → PUBLISHED → LIVE ↔ PAUSED` lifecycle and its terminal `ENDED` or `CANCELLED` transitions. Issuance requires a published, live, or paused event, and the invitation expires no later than the scheduled end. New check-ins are open only while `LIVE` and within the scheduled time. Pause closes new check-ins, resume reopens them during the schedule, and end or cancellation closes them immediately. A valid existing guest can still see their own status within their session lifetime. Invites can be rotated or revoked without invalidating successful check-ins.

## Guest flow

Use the link in a private browser context on the same computer. Show event name, time, and check-in state after validating the invitation. The guest chooses **Join and check in**, supplies a name and any required entry code, and actively attests to being 18+ and consents to the local demo policy. Confirm success only after the server commits, and restore the confirmation on reload. The link and QR are shareable for the local demo and carry a notice that a link can be shared and check-in is self-reported. The loopback link is intended for the computer running Catalyst.

Check-in is subject to time, permission, consent, and capacity checks. Admission in this single-meeting-point flow is capped at the smaller of the event capacity and approved meeting-point capacity. The organizer sees an aggregate count and guests see their own attendance. Collect optional interests and attendee accessibility preferences with availability in Spec 005. Matching and activities during the event follow later specs.

The [acceptance criteria](acceptance.md) include the local walkthrough. See the [plan](plan.md), [tasks](tasks.md), [data model](data-model.md), [HTTP contracts](contracts/api.md), and [local verification](verification.md).
