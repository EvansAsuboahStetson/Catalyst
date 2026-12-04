# Spec 002 data model

Use UUID primary keys, database timestamps in UTC, and additive migrations. See the [identity specification](spec.md) and [Spec 003 event model](../003-events/data-model.md).

| Record | Proposed fields and constraints |
| --- | --- |
| User and external identity | User identifier and status. Identity references the user and holds a unique issuer and subject pair. Local organizer eligibility is granted by fixture seed or authorized server operation. |
| Organization | ID, name, creation timestamp. |
| Organization membership | Unique organization and user pair. Role is owner or staff, with an active or revoked status. The first owner insert shares the create transaction. |
| Organizer session | Unique credential digest, user ID, expiry, and revocation time. Keep CSRF proof bound to this session. Read organizer eligibility and membership from current records. |
| Guest session | Unique credential digest, event ID, optional attendance ID while pending, and expiry or revocation status. Activation binds the session to one attendance in the same event. Spec 003 supplies the event and attendance foreign keys and migration. |
| Audit entry | Actor ID, organization or event scope, action, timestamp, and correlation ID. Append privileged state changes with minimal metadata. |

Use the local seed to create known synthetic subjects. Event staff assignments reference a staff member of the event's organization and an explicit operation set. Persist their event foreign keys in Spec 003. Keep the approved post-event access cutoffs and separate application and test credentials. The real guest upgrade transaction and public data-request workflow are future work.
