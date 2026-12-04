# Spec 002 acceptance criteria

Run on disposable local PostgreSQL and with synthetic identities. Record each check against its requirement and the command or browser steps used.

| Check | Requirement | Scenario and expected result |
| --- | --- | --- |
| AC-002-01 | IDN-01 | Enable and seed the local demo. Open `/organizer`, sign in as the demo organizer, reload, and confirm the same organization is shown. Sign out and verify that the page and a replay using the old session both require sign-in. |
| AC-002-02 | IDN-01 | Try the demo endpoint with the flag off, a non-loopback origin, and hosted configuration including `RENDER=true`. The endpoint is unavailable when disabled and hosted startup rejects enabled demo configuration. A valid localhost fixture can start without provider credentials. |
| AC-002-03 | IDN-01, IDN-03 | Send a mutation from a cross-origin request or with a missing or incorrect CSRF proof. The API rejects it before any write. A supplied actor ID or role is rejected as an unexpected field. |
| AC-002-04 | IDN-02 | Create an organization with the permitted demo actor. One organization and one active owner membership commit together. Retry with the same idempotency key and same request to return the existing organization. A rollback leaves neither row. |
| AC-002-05 | IDN-02, IDN-03 | Using owners of two fixture organizations and a staff actor assigned to one event, verify in-scope permissions, denial of cross-organization requests, and denial for an unassigned operation. Unknown and unauthorized event IDs yield the same scoped error. A guest credential grants zero organization capabilities. |
| AC-002-06 | IDN-03 | Revoke a fixture membership or event staff grant while the actor is signed in. The next protected API request is denied. Exercise the same policy with a simulated event room request or reconnect and verify denial. The existing transport-only Foundation connection remains available. |
| AC-002-07 | IDN-04 | With a synthetic event scope, resolve a pending credential only for its join attempt. After activation it resolves the assigned attendance in that event. A token for another event, an expired credential, or a revoked credential is rejected. Test the approved post-event expiry calculation at its boundary. |
| AC-002-08 | IDN-03, IDN-04 | Use independent organizer and guest browser contexts. Verify that the guest flow and credential confer no organizer access. Clearing or revoking one session preserves unrelated sessions. Spec 003 repeats the scenario against real event and attendance records. |

Accept the local identity slice after session and permission tests, PostgreSQL migration tests for organizer and organization tables, and the organizer browser sign-in check pass. Verify the combined organizer-to-guest walk in [Spec 003](../003-events/acceptance.md).
