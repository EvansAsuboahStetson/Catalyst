# Spec 003 HTTP contracts

Use the [Spec 002 session and CSRF boundary](../../002-identity/contracts/api.md). Organizer routes resolve the actor from the organizer cookie and authorize the organization or event on every request. Guest credentials are scoped to one event. The organizer views the checked-in count and the guest views their own record. See the [OpenAPI contract](events.openapi.yaml) for request and response shapes.

| Method and route | Input | Success |
| --- | --- | --- |
| `GET /v1/organizations/{orgId}/events` | Authorized organization | In-scope summaries with ID, title, state, schedule, and count. Staff see only events they are assigned to. |
| `POST /v1/events` | Organization, title, category, time zone, UTC start/end, capacity, and optional draft setup | `201` returns the draft and revision. |
| `GET /v1/events/{id}` | Authorized organizer event | Event details, draft setup, state, revision, and count. |
| `PATCH /v1/events/{id}` | Draft settings and expected revision | `200` returns the edited draft and revision. |
| `POST /v1/events/{id}/publish` | Expected revision | `200` returns the published event. |
| `POST /v1/events/{id}/state` | Action `open_check_in`, `pause`, `resume`, `end`, or `cancel` and expected revision | `200` returns state, schedule, and revision. |
| `POST /v1/events/{id}/join-invitation` | Expected revision, optional entry code, and either `expiresInMinutes` (1 to 10,080) or absolute `expiresAt` | `201` issues or rotates a link and returns its expiry and revision. The database clock determines relative expiry, capped at scheduled event end. Omit both expiry fields to use event end. The initial success includes the shareable link. A replay returns the issued metadata. |
| `DELETE /v1/events/{id}/join-invitation` | Expected revision in `If-Match` | `200` returns the revoked invitation metadata and event revision. |
| `POST /v1/events/{id}/join-preview` | Invitation token from the link fragment | `200` returns safe event summary, check-in availability, entry-code requirement, and policy version. If check-in is open it sets a pending guest cookie and returns session-bound CSRF proof. |
| `GET /v1/events/{id}/join-preview` | Valid pending guest cookie | `200` returns current join summary and CSRF proof for a reload. |
| `POST /v1/events/{id}/join` | Pending guest cookie, CSRF, idempotency key, display name, adult attestation, policy version and acceptance, and entry code if required | `201` activates the guest session and returns the new check-in. A valid replay returns the same attendance and refreshes the cookie. |
| `GET /v1/events/{id}/me` | Active guest cookie | `200` returns event status, own attendance, and active session details within scope. |
| `POST /v1/events/{id}/attendance/{attendanceId}/revoke` | Scoped organizer permission, expected revision, and idempotency key | `200` returns updated event count and revision. Audit the revocation. |

Use `Idempotency-Key` for organizer writes and guest activation. Return `404 NOT_FOUND` for unknown or unauthorized scoped resources. Use `409 STALE_REVISION`, `CHECK_IN_CLOSED`, `EVENT_FULL`, or `IDEMPOTENCY_CONFLICT` for conflicts. Return `422` for input or consent validation and a generic join denial for invalid credentials or entry code, with `429` when rate-limited. Use `Cache-Control: no-store` for credential or session responses. Generate the displayed QR from the issued join URL in the browser.
