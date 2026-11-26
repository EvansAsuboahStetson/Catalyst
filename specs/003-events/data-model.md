# Spec 003 data model

All event-scoped writes use the database clock and the event's organization context. Use UUID keys and additive migrations under the [Foundation database binding](../001-foundation/data-model.md).

| Record | Proposed fields and constraints |
| --- | --- |
| Event | Organization, title, category, IANA time zone, start and end UTC instants, state, revision, capacity, checked-in count, and optional terminal time. Require start before end, capacity within the pilot limit of 200, and count from zero to capacity. |
| Event staff assignment | Event and organization membership scope, active status, and explicitly granted operations. Enforce consistent organization IDs through the foreign keys. |
| Zone | Event, public meeting-point name, directions, accessibility information, capacity, hours, and organizer approval. Store one for the initial flow and allow extension in Spec 004. |
| Activity template and event selection | Versioned built-in five-minute conversation template with minimum two participants, a bounded group size, seated option, and no equipment requirement. Persist the enabled selection for the event and its version. |
| Join invitation | Event, unique token digest, optional keyed entry-code digest, expiry, issuer, and revocation time. Enforce at most one unrevoked invitation per event. Mark the old record revoked before issuing a replacement under the event lock. |
| Attendance | Event, stable guest session reference, display name, database check-in time, consent version and attestation, and status. Unique initial session per attendance in the same event. Count only checked-in attendance. |
| Guest session | Spec 002 credential digest and scope, pending invitation binding, expiry and revocation, and attendance reference while active. All linked rows share the event. |
| Mutation record | Operation, actor or session scope, idempotency key, request fingerprint, and stable result reference. Exclude raw invitation, code, CSRF, and session values. |

Hold the event lock during joins and capacity-affecting mutations. Maintain the checked-in counter in the database in the same transaction as actual attendance state transitions. Rejected or duplicate check-ins leave the counter unchanged. The guest status endpoint derives the post-event cutoff from the earlier of scheduled end or recorded terminal time, plus 24 hours. Invitation expiry and revocation block new joins. Authorized attendance revocation ends the affected session access and releases its seat under the same transaction rules.
