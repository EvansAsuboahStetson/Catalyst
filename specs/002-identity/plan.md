# Spec 002 implementation plan

**Approved · Implemented locally**

Use the existing same-origin React and NestJS entrypoints, runtime bindings, and local Compose PostgreSQL. Keep the transport probe, health routes, and Foundation test fixture intact. Use a separate explicit demo setting for organizer access, with deterministic, idempotent seeding in the local bound database.

## Modules and interface

- Add an identity module that maps a server-selected local fixture to a stable issuer and subject, validates organizer sessions, rotates browser credentials when signing in, and revokes them on sign-out. Keep the provider adapter behind this identity boundary.
- Add an organization module for create and list and an authorization service that resolves membership and granted event operations. Use tenant-scoped queries and check permissions per request. Spec 003 supplies persisted event assignments and applies these checks on its routes. The event socket policy is exercised through a fixture until a later feature adds event rooms.
- Add event-scoped guest session logic for pending, active, expired, and revoked credentials. Test against a synthetic event boundary. Introduce the guest-session table alongside the event and attendance tables in Spec 003.
- Add an organizer entry at `/organizer` with a clear demo sign-in action and organization selection. Add an app route fallback for browser refreshes on known UI routes. Keep API, socket, and health requests on their own handlers.

## Security and operations

Bind the public demo URL to `http://127.0.0.1:3000`. Require an exact trusted origin and JSON with an application request header for pre-session POSTs. Use a session-bound CSRF value after sign-in, with the current session endpoint supplying it on reload. Put only opaque credentials in HttpOnly cookies and return browser session metadata with `Cache-Control: no-store`. Use separate organizer and per-event guest cookies. Follow the Foundation startup checks for the deployment environment and approved database binding. Local fixtures require a local database and the loopback origin as well as the explicit flag.

Migrate organizer identity, organization, and membership additively in `foundation_app` through the guarded runner. Grant the web runtime only the required operations, keep the worker separate, and keep audit records free of raw tokens, CSRF values, or names. Record safe failure categories and correlation IDs. Run unit token and authorization tests, database transaction checks, and browser sign-in and sign-out checks. A hosted identity adapter and any hosted rollout require separate approval.
