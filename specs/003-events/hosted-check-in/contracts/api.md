# Hosted check-in API additions

**Hosted paths and responses**

| Route | Result |
| --- | --- |
| `GET /auth/organizer/start` | Create a browser-bound OIDC attempt and redirect to the configured organizer provider. |
| `GET /auth/organizer/callback` | Verify and consume the attempt. For a verified and enrolled organizer, issue the app cookie and redirect to `/organizer`. |
| `GET /auth/staging/start` and `GET /auth/staging/callback` | Staging-only tester sign-in. Issue a separate tester session for an allowed subject and redirect to a fixed staging entry page. |
| `GET /v1/staging/tester-session` | Return the current tester session's CSRF value. |
| `POST /v1/staging/tester-session/logout` | Revoke the staging tester session and clear its cookie with the applicable CSRF and origin checks. |
| `GET /v1/session` and `POST /v1/session/logout` | Use the existing organizer session response and CSRF-protected logout. Hosted organizer sessions originate in managed sign-in. |
| Existing event and attendance routes | Serve the existing scoped inputs and responses. Generate guest links on the configured HTTPS origin. Guests use their own attendance ID as the check-in reference for support. |

Hosted credentials use host-only, Secure, HttpOnly cookies with a SameSite policy compatible with the verified callback flow. Apply existing CSRF and origin requirements for writes. Scope guest cookies to the event API and use `Cache-Control: no-store` for sensitive responses. Sign-in starts return `429` with `Retry-After` when the client or process-wide limit is reached. Callbacks return a generic `401` for rejected sign-ins or `503` for an unavailable dependency. Keep return targets fixed and invitation fragments in the browser.

Hosted join previews return `policyVersion` and `policyNotice`. Join accepts the current version only. The guest confirmation returns the existing attendance UUID as the reference for owner revocation.

On staging, a guest tester signs in through the tester gate in their own browser session before opening the event link. Production join uses the invitation and guest session constraints. [Identity contract](../../../002-identity/contracts/api.md) · [Event contract](../../contracts/api.md)
