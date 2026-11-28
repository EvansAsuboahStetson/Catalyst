# Spec 005 Presence, Social Windows, and crew consent

**Approved by founder · November 28, 2026**

A checked-in guest can signal availability for an optional activity and withdraw it at any time. Guests can form a temporary crew for the same event. Each guest controls their own participation.

| Requirement | Proposed behavior |
| --- | --- |
| ATT-02 | Check-in records presence and starts with availability closed. Closing availability preserves check-in. Presence is self-reported. |
| WIN-01 | A checked-in attendee can open a 15- or 30-minute Social Window, extend it, pause it, or close it. The server clock determines expiry. Reopening starts a new version. |
| CREW-01 | A checked-in attendee can create a crew or join one with an event-scoped code. Joining is explicit, membership is limited to one active crew per attendee per event, and the proposed maximum is four members. |
| CREW-02 | Crew availability requires current individual consent and an open Social Window from each participating member. Membership or consent changes invalidate the previous crew eligibility version. Any member can withdraw. No member can consent on behalf of another. |

## Lifecycle and scope

An event pause leaves windows counting down. Ending or cancelling the event closes them. Revoked or expired guest access provides no window or crew access. Window and crew changes use event-scoped authorization, transactional state changes, and safe retries. Activity matching and offer handling follow in Spec 006.

The first staging walkthrough uses one synthetic guest to check in, open and reload a window, and close it. The second uses two synthetic guests to test joining, consent, and withdrawal.

[Approved design](../../docs/architecture/catalyst-design.md) · [Acceptance checks](acceptance.md)
