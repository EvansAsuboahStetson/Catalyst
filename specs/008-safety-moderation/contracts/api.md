# Spec 008 API contract

All paths are event scoped under `/v1/events/:eventId/safety`. Guest actions require active event attendance, and writes require the existing same-origin, CSRF, and idempotency headers.

| Method and route | Result |
| --- | --- |
| GET `/` | Returns `{ people }` for current and remembered crew peers, shared activity peers, and the caller's own blocks. Each entry has `id`, `displayName`, the caller's `blocked` state, and `canBlock` for active check-ins. Revoked peers remain reportable. |
| PUT `/blocks/:targetId` | Adds the caller's directional block against a peer with an active check-in. Send an empty JSON object. Returns `{ blocked: true }`. A new block reconciles unfinished activities in the event transaction. |
| DELETE `/blocks/:targetId` | Removes the caller's directional block if present. Returns `{ blocked: false }`. |
| POST `/reports` | Accepts `subjectId` or null for the event, `category` of `conduct`, `accessibility` or `other`, and an optional `description` of up to 500 characters. Returns 201 and the report ID. |
| GET `/reports` | Returns up to 50 visible reports per page to organization owners and staff with the event's `moderate` permission. Pass the returned `next` ID as the `before` query parameter to read the next page. Check-in revocation uses the existing endpoint and its separate permission. |

Reports become unavailable 30 days after the effective event end and are pruned on app startup and hourly while the app runs. Documented safety or legal holds can be recorded by the schema owner through the staging maintenance path. Past crew membership can be recovered from the migration's snapshot of existing crews and from future crew joins. Historical activity membership comes from existing invitations.

## Organizer attendance lookup

`POST /v1/events/:eventId/attendance/search` accepts `{ query }` with a display name or part of a name, up to 80 characters. The request requires an organizer session, same-origin and CSRF checks, and the event’s `revoke_attendance` permission. The query stays in the request body and matches names case-insensitively. The response contains `{ guests, truncated }` with up to 50 active check-ins from the selected event. Each guest entry has `id`, `displayName`, and `checkedInAt`. Revocation uses the existing audited endpoint.
