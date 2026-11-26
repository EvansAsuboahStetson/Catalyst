# Hosted check-in verification

**2026-11-26 · `codex/hosted-check-in`**

| Check | Command or procedure | Observed result |
| --- | --- | --- |
| AC-HCI-01 | `pnpm test:integration` using disposable PostgreSQL | Hosted configuration rejects missing or mismatched settings, local demo and tester configuration, a non-HTTPS or loopback origin, and a mismatched database marker. The new migration applied over the populated prior schema. A second deploy succeeded and kept the seeded organization. The existing local acceptance databases also migrated from empty. |
| AC-HCI-02 | `pnpm test:integration` using a synthetic OIDC issuer, signed ID tokens, and real app HTTP requests | The enrolled organizer signed in. Each callback used the expected PKCE verifier. Invalid signature, issuer, audience, nonce, state, stale authentication, absent MFA, and replay were denied. Unenrolled, disabled, and membership-revoked organizers were denied. Provider role claims left the app's staff role unchanged. Organizer logout invalidated the previous credential. |
| AC-HCI-03 | `pnpm test:integration` | The staging tester gate rejected app and asset requests, polling and WebSocket requests, invalid tester sign-in, expired and revoked sessions, and unauthorized reconnects. A separate tester session could join an event. The tester could neither use another tester's organizer credential nor complete their organizer callback. Logout disconnected an open socket. Public probes and staging no-index headers were verified. |
| AC-HCI-04 and AC-HCI-05 | `pnpm test:integration` and `pnpm test:e2e` | The hosted API fixture created, published, and opened an event, generated an HTTPS invitation, paused and resumed check-in, accepted a synthetic guest, and returned the confirmation after reload. The count rose once. The event owner revoked the referenced attendance once. A guest and another organization's owner were denied. The existing demo tests also decoded the QR and exercised a separate mobile Chromium guest session, capacity, link rotation, and code limits. |
| AC-HCI-06 | `pnpm test:integration` | The current notice version and text appeared in preview. Stale consent was rejected. A synthetic confirmation expired 24 hours after the scheduled end, and revocation denied access immediately. The existing demo suite verified log redaction. Inspect public ingress and identity logs after setup. |
| AC-HCI-07 | `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm test:local` | Passed. The acceptance run reported 11 Vitest checks, 2 Jest checks, 19 integration results including subtests, 4 Playwright checks, 1 provider transaction proof, and 3 release verifier checks. The GitHub PR check records the tested source SHA and disposable image scan. |
| AC-HCI-08 | Review published free plan coverage and production release requirements | Founder approved a $0 testing budget. The preview provider combination is proposed for a separate setup decision. Verify the real MFA claims, scoped migration grants, and applicable private-repo reviewer rules before hosted acceptance. [Provider proposal](../../001-foundation/providers.md#free-testing-phase) |

## Hosted sign-in review fixes

| Check | Command | Observed result |
| --- | --- | --- |
| AC-HCI-01 | `pnpm test:integration` | Startup recovered from transient discovery errors, stopped after three failed attempts, and rejected a mismatched issuer on the first attempt. Migration replay used a populated disposable database. |
| AC-HCI-02 and AC-HCI-03 | `pnpm test:unit`, `pnpm test:integration` | A saturated client left other clients' budgets available. The process-wide limit and both budgets' reset were verified with an in-memory clock. Database and provider failures returned `503` and a separate log event. Invalid grants and failed assurance checks returned `401`. |
| AC-HCI-04 and AC-HCI-07 | `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test:local` | Passed with Node 25.8.1 and installed Chrome. The suite recorded 14 Vitest, 2 Jest, 23 integration, 4 browser, 1 provider transaction, and 3 release verification results. The app-bundled Node 24.22.3 failed to load the locally installed Vite native binding. GitHub CI checks the pinned version on Linux. |
| AC-HCI-07 | `pnpm audit --audit-level high` | Passed the high-severity threshold. The audit reported two moderate and one low finding in the locked dependency tree. |

Verify client-address attribution through the configured staging ingress with two synthetic clients during the approved rehearsal. The PR workflow builds and scans the disposable image.

## Hosted evidence pending

- The hosted smoke suite, Safari and Chrome phone walkthrough, and ingress and provider log checks require a staging URL and approved synthetic identities. The local issuer fixture exercises the app's verification boundary.
- The preceding-image compatibility run, signed-off image, worker rollout, migration and recovery rehearsal, and exact-release approval depend on the reviewed staging candidate and approved environment.
- The notice, staffed support workflow, retention cleanup, restore proof, and owner commissioning remain prerequisites for real guests.
