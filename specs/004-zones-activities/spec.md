# Spec 004 Zones, resources, and activity library

**Approved by founder on November 27, 2026**

An organizer can configure multiple approved public meeting zones and choose curated activities that fit the event. This extends the single meeting point and built-in Conversation starter in [Spec 003](../003-events/spec.md). Requirements come from the [approved design](../../docs/architecture/catalyst-design.md#4-product-requirements).

| Requirement | Proposed behavior |
| --- | --- |
| ZON-01 | An authorized organizer can configure named event zones with public directions, accessibility information, positive capacity, operating hours, and resource tags. The server validates the zone's hours against the event schedule. Moving both draft event boundaries by the same elapsed time shifts open zones with the event. Open whole-event zones follow both event boundaries. Changing the event's duration preserves custom zone hours and requires the new schedule to contain them. Closed zones retain their recorded hours and do not constrain rescheduling. A zone is eligible only when approved, open, available for the activity's full duration, and able to meet its capacity and resource needs. |
| ZON-02 | Authorized event staff can close a zone immediately. Closed zones are excluded from eligibility. The Spark specification will cover cancellation, notification, and fresh acceptance for any replacement invitation. |
| ACT-01 | Organizers select from a curated library. Each versioned template specifies duration, minimum and maximum group size, resource needs, and accessibility information or alternatives. The existing Conversation starter remains available. |
| ACT-02 | Authorized organizers can select activities while the event is a draft. Authorized event staff can suspend or resume a selected activity while the event is unfinished. Disabled or suspended activities are excluded from eligibility. |
| EVT-01 | Publishing requires at least one compatible pair of an approved zone and an enabled activity. The zone and event must fit the activity's minimum group size, and an overlapping period must fit the full activity duration. Maximum group size applies when forming an actual group in Spec 006. Staff closures and suspensions can reduce availability after publication. |

## Compatibility and scope

Preserve existing event and check-in behavior, including the original approved meeting point for guest check-in and its existing admission cap. Additional activity zones do not increase admission capacity. Existing events retain their configured meeting point and Conversation starter selection during migration. Event and organization authorization applies to every read and write. Guest responses expose only the public information intended for check-in.

Reuse the existing event lifecycle and database. Assignment, reservations, Social Windows, crews, matching, and participant notifications follow in their respective specs. Use curated fixtures in local and staging verification.

See the [proposed acceptance checks](acceptance.md).

After publication, organizers can confirm an accessible route or close the area if the route is no longer suitable. Route confirmation can be cleared while the event is a draft.
