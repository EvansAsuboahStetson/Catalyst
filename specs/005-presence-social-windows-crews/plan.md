# Spec 005 implementation plan

1. AC-005-01 and AC-005-02. Add an additive migration for the current window and its revision. Exercise server-clock boundaries and transitions with unit tests. Use the event row lock, guest cookie, CSRF, and mutation replay for writes. Return the effective window with guest status. Close all windows on terminal event changes.
2. AC-005-01 and AC-005-02. Add guest controls for opening, extending, pausing, and closing a window. Show the server-set expiry and refresh at expiry. Verify persistence across reload.
3. AC-005-03 through AC-005-05. Add event-scoped crew and membership tables. Serialize crew writes with the existing event lock and enforce four seats, one active membership per guest, and private crew reads. Use the checked-in guest session, CSRF proof, and mutation replay for crew actions.
4. AC-005-04 and AC-005-05. Add guest controls for creating, joining, refreshing, consenting, withdrawing, and leaving. Derive availability from all current members and their effective windows. Verify concurrent joins, scoped authorization, pause and resume, and withdrawal.
5. AC-005-06. Require a crew lock before consent. Reject joins while locked and reset consent and the code when unlocked. Verify stale actions and the remaining members' consent after a departure.
6. Run local and CI checks. Review each PR into staging and deliver the corresponding synthetic walkthrough.
