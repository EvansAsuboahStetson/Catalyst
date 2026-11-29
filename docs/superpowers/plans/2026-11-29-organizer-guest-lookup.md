# Organizer guest lookup implementation plan

The founder approved event-scoped lookup of active check-ins by display name for owners and staff with attendance revocation permission. This extends SAF-01, AC-003-09, and AC-HCI-05.

1. Extend the hosted integration test to cover matching, event and role isolation, and removal from results after revocation.
2. Add a bounded lookup authorized by the existing event permission. Return the attendance reference, display name, and check-in time.
3. Add a search form to the organizer event page and confirm selection before using the existing audited revoke action.
4. Run type checks, lint, hosted integration, and the existing browser suite on synthetic data.
