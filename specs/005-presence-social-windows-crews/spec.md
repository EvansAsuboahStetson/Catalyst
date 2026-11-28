# Spec 005 Presence, Social Windows, and crew consent

**Approved by founder · November 28, 2026**

A checked-in guest can signal availability for an optional activity and withdraw it at any time. Guests can form a temporary crew for the same event. Each guest controls their own participation.

| Requirement | Proposed behavior |
| --- | --- |
| ATT-02 | Check-in records presence and starts with availability closed. Closing availability preserves check-in. Presence is self-reported. |
| WIN-01 | A checked-in attendee can open a 15- or 30-minute Social Window, extend it, pause and resume it, or close it. Pausing saves the remaining duration. Resuming uses that duration, capped at the scheduled event end. The server clock determines expiry. Opening after closing or expiring starts a new version. |
| CREW-01 | A checked-in attendee can create a crew or join one with an event-scoped code. Joining is explicit, membership is limited to one active crew per attendee per event, and each crew can have up to four members, including its creator. |
| CREW-02 | Crew availability requires current individual consent and an open Social Window from each participating member. Membership or consent changes invalidate the previous crew eligibility version. Any member can withdraw. No member can consent on behalf of another. |

## Lifecycle and scope

An event pause leaves windows counting down. Ending or cancelling the event closes them. Revoked or expired guest access provides no window or crew access. Window and crew changes use event-scoped authorization, transactional state changes, and safe retries. Activity matching and offer handling follow in Spec 006.

The attendance row stores the current window. The revision increments on edits for concurrency checks. The version identifies a newly opened window and stays the same during extension, pause, and resume. For eligibility, require an open window whose expiry is strictly after the server time, before the event ends, with current event and attendance authorization. A stored `OPEN` row can have an elapsed deadline. An extension leaves the window version intact. Crew eligibility also needs current consent and membership.

Crews form by code. Any member can lock the crew to close joining and open consent. Any member can unlock the crew to clear everyone's consent and issue a new code. Guests who previously consented see a notice asking them to review the crew and consent again. Leaving or having attendance revoked keeps the smaller crew locked and preserves the remaining members' consent.

Guests can withdraw consent and stay checked in with their crew, or leave the crew entirely. A grant checks the guest's current membership and consent revision so a delayed request cannot undo a withdrawal or unlock. Locking, unlocking, membership and consent changes, and a member opening a new window, pausing it, or closing it advance the crew eligibility version. Only locked crews can be available. Availability lasts only until the earliest eligible member deadline and is false while the event is paused.

The first staging walkthrough uses one synthetic guest to check in, open and reload a window, and close it. The second uses two synthetic guests to test joining, consent, and withdrawal.

## Follow-up

Let organizers set the maximum crew size per event in a later release. Review the supported range and when organizers can change the limit as part of that work.

When implementing matching in Spec 006, decide how to handle locked crews with one member. If a crew member never consents, the other guests can leave and form a new crew.

[Approved design](../../docs/architecture/catalyst-design.md) · [Acceptance checks](acceptance.md)
