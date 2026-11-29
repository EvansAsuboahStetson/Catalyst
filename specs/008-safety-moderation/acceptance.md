# Spec 008 acceptance

- **AC-008-01–05** cover private unblock, reciprocal blocks, ownership, repeat calls, fresh offers, and preservation of historical activity and moderation state. See the [spec](spec.md).
- **AC-008-06** A guest can report the event or a related guest before an activity finishes. A retry returns the original report ID.
- **AC-008-07** An event owner and assigned moderation staff can read reports. Guests, other organizations, and unassigned staff are denied.
- **AC-008-08** A block prevents matching in either direction and closes any shared unfinished activity. The other guest sees neutral wording and no block notification.
- **AC-008-09** The scheduled cleanup removes expired reports and retains those under a documented hold.
- **AC-008-10** Two browser sessions can submit a report, block and unblock a known guest, and see the report only on the authorized organizer page.
- **AC-008-11** (SAF-008-04, AC-003-09, AC-HCI-05) The owner and staff with attendance revocation can find active check-ins in the selected event using a case-insensitive name search. Deny guests, other organizations, and staff without this permission. Confirm revocation for the selected guest, then verify the guest loses access and disappears from the results.
- **AC-008-12** (SAF-008-01–03) After revocation and a guest list refresh, the former peer is absent from block controls and a new block request is denied. The peer remains selectable for a report about the prior interaction. Existing blocks and reports persist.
