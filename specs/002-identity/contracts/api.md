# Spec 002 HTTP contracts

All routes use the existing same-origin application. JSON responses with session information use `Cache-Control: no-store`. The organizer actor comes from the session cookie. See the [OpenAPI contract](identity.openapi.yaml) for request and response shapes.

| Method and route | Request | Success |
| --- | --- | --- |
| `POST /v1/local/organizer-session` | Empty JSON, trusted Origin, and application request header | `200` sets a new organizer cookie and returns synthetic organizer display label and CSRF value. The route is available only in the configured local demo. |
| `GET /v1/session` | Organizer cookie | `200` returns display label and CSRF value. |
| `POST /v1/session/logout` | Organizer cookie and CSRF header | `204` revokes the session and clears its cookie. |
| `GET /v1/organizations` | Organizer cookie | `200` returns active organizations with ID, name, and membership role. |
| `POST /v1/organizations` | Organizer cookie, CSRF header, idempotency key, and `name` | `201` returns the organization and its new owner membership. A valid retry returns the original outcome. |

Return `401 UNAUTHENTICATED` for a missing or invalid organizer session, `403 FORBIDDEN` for rejected origin or CSRF or missing create eligibility, and `404 NOT_FOUND` for unavailable or unauthorized scoped entities. Return `409 IDEMPOTENCY_CONFLICT` for a reused key with different input. Event and guest routes are defined in [Spec 003](../../003-events/contracts/api.md).
