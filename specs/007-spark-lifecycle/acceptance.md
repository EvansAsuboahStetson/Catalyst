# Spec 007 acceptance checks

| ID | Requirements | Evidence |
| --- | --- | --- |
| AC-007-01 | SPK-01, SPK-02 | First acceptance still waits. Final acceptance shows the same area, directions, group code, and arrival deadline in both authorized sessions. The arrival deadline is anchored to final confirmation. Before confirmation or from a different guest or event, private details are unavailable. |
| AC-007-02 | SPK-02, SPK-03 | First arrival records only the caller’s arrival. Both arrivals start the activity once and show the same prompt and finish deadline on both browsers. Refresh or reconnect recovers the correct state. |
| AC-007-03 | SPK-03, SPK-04, MAT-02 | First completion keeps the activity in progress. Final completion preserves both arrival and completion records, releases the two holds and reservation, and commits one shared completion and outbox entry. Repeat and concurrent requests stay idempotent. Verify the crew version remains consumed. |
| AC-007-04 | SPK-02, SPK-04 | Zero and one arrival lead to abandonment. A request just before the deadline can count. At the deadline or after it, including a request delayed by the event lock, it cannot start an activity. |
| AC-007-05 | SPK-04, MAT-02 | An in-progress activity with a missing completion abandons at cutoff. Repeated or delayed sweeps and restart reconcile it once and release capacity. A committed completion wins a later expiry job. |
| AC-007-06 | EVT-02, SPK-03, SPK-04 | An ordinary event pause cancels pending offers and lets confirmed or in-progress activity continue. Zone closure or event end or cancellation stops unfinished activities and releases both holds and the reservation. |
| AC-007-07 | CREW-02, SAF-01, SPK-03 | Guest withdrawal, lost crew eligibility, revoked attendance, or a new block invalidates the affected active activity. The other guest sees neutral status. Race invalidation against start and against completion and verify state and release reflect transaction order. |
| AC-007-08 | MAT-02, SPK-04 | Seed pre-upgrade pending, confirmed, and terminal offers. Migration replay succeeds. An existing confirmed offer with null lifecycle timestamps uses the old cleanup path. The migration creates no historical arrival or completion. |
| AC-007-09 | SPK-03, SAF-01 | Only the assigned guest can arrive, finish, or withdraw for themselves. An authorized organizer can cancel and produces an audit record. A different tenant, wrong session, missing CSRF, or stale revision cannot change the activity. |

## Minimum browser evidence

Two independent browser contexts on the same synthetic event show **Activity confirmed**, **Waiting for your crew to arrive.**, the shared prompt, **Waiting for your crew to finish.**, and **Activity completed**. Reload before the second arrival and after the first completion. Run a separate no-show case and verify the remaining guest sees abandonment, with matching space freed in the database test. Drive deadlines using disposable database fixtures or the test harness; use the server clock for assertions.
