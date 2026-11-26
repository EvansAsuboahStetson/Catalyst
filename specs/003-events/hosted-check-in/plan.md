# Hosted check-in implementation plan

**Approved for local implementation and GitHub checks · 2026-11-26**

## Application slices

1. **Staging identity.** Reuse Foundation runtime and database binding checks. Add an approved OIDC adapter using a short-lived, single-use authorization code transaction with PKCE, state, and nonce. Bind it to the browser, expected client ID, trusted issuer, and exact HTTPS callback. Map verified subjects to a tester allowlist and check current eligibility on HTTP access and Socket.IO reconnect. Prove the provider's MFA configuration with synthetic identities.
2. **Hosted organizer and guest flow.** Separate the local session entrypoint from reusable organizer, event, and guest handlers. Have the operator enroll the first owner and organization by verified issuer and subject. Issue an app session only after membership checks. Reuse invitation, check-in, and revocation transactions. Generate links from the validated HTTPS origin, set secure event- or role-scoped cookies, and show the active policy version and check-in reference in the relevant guest views.
3. **Owner rehearsal and real-guest readiness.** Rehearse with synthetic attendee inputs. Test pausing or closing check-in, support, and revocation by check-in reference. Review consent and the proposed owner-run cleanup procedure for real guest use. Verify the cleanup with staging data and a restored fixture and record evidence without guest identities or credentials.

The managed tester gate and check-in flow share a feature branch because the tester gate is required to exercise the hosted flow in staging mode. Review it through a PR into `staging` after the Foundation PR. Apply the schema extension before starting the hosted web process. Exercise a populated upgrade and verify the preceding image against the expanded schema before hosted release. [Data model](data-model.md) · [API changes](contracts/api.md)

## Hosted web settings

| Setting | Expected value |
| --- | --- |
| Foundation environment and trust settings | The matching environment, database binding, canonical HTTPS origin, OIDC issuer, and confidential OIDC client ID as the audience. Use separate settings and resources for each environment. |
| `CATALYST_HOSTED_CHECK_IN` | `1` is required for the staging and production web process to start. |
| `CATALYST_SESSION_SECRET` | Separate 32-byte random secret encoded as lowercase hex for each environment. |
| `CATALYST_OIDC_CLIENT_SECRET` | The confidential client secret for that issuer and client. Use `client_secret_post`. |
| `CATALYST_AUTH_MFA_CLAIM` | `amr` for a validated provider that emits the standard `mfa` method, or a namespaced HTTPS claim whose Boolean value is true after a successful MFA challenge. |
| `CATALYST_STAGING_TESTER_SUBJECTS` | Comma-separated verified subjects from the staging issuer. Keep this setting out of production. |
| `CATALYST_TRUSTED_PROXY_ADDRESSES` | Optional comma-separated IP addresses of trusted reverse proxies. The app uses the nearest untrusted address from the socket peer and forwarded chain for client limits. Without configured proxies, it uses the socket peer. |
| `CATALYST_POLICY_VERSION` and `CATALYST_POLICY_NOTICE` | Version and plain text of the approved notice for that rehearsal or event. Change the version when the terms change. |

Register the exact `https://<origin>/auth/organizer/callback` and, for staging, `https://<origin>/auth/staging/callback` as allowed redirect URLs. Verify RS256 signatures and a fresh `auth_time` with a real MFA challenge before sharing a hosted URL. Set the ingress to preserve the canonical Host header and redact callback queries. Keep the web runtime credential separate from the migration credential.

The operator confirms the enrolled organizer's immutable provider subject and issuer, then uses a scoped operator connection to create the `app_user`, `external_identity`, organization, and owner membership in one transaction. Stage tester subjects are configured independently. Verify the enrolled owner and one guest tester in separate browser sessions.

At commissioning, confirm the actual ingress chain and verify that forwarded client addresses come from the configured proxy hops. Exercise separate sign-in and entry-code attempt budgets for two synthetic clients. The hosted process allows 30 sign-in starts per client address and 600 total per minute, shared across its sign-in routes. Only admitted starts count against the shared limit. Staging preview requests are throttled per tester session. [Express proxy configuration](https://expressjs.com/en/guide/behind-proxies.html)

OIDC discovery uses a five-second timeout per attempt with up to two retries for network failures, timeouts, and provider server errors. Startup still requires valid provider metadata. A callback dependency failure returns a generic `503` and logs `managed-sign-in-unavailable`. A rejected sign-in returns `401` and logs `managed-sign-in-denied`.

### Session secret rotation

Keep `CATALYST_SESSION_SECRET` stable during routine deploys and rollbacks. It keys organizer sessions, CSRF values, request proofs, and invitation entry codes. For a planned rotation, pause live check-in, switch the secret in the affected environment, and have organizers sign in again. Rotate each active code-protected invitation with a new entry code and share the replacement link before reopening check-in. Guests should reload their pages for fresh CSRF values. After an interrupted write, reload to confirm its state before retrying.

## Release controls

Confirm plans and budget before provisioning. Verify how the web pre-deploy process receives the migration credential and which runtime roles can access it. Keep migration privileges and registry publication scoped to their environments. Build one immutable image from the reviewed staging commit. Verify the web migration and readiness first, then worker rollout and heartbeat on the same digest. [Provider and budget proposal](../../001-foundation/providers.md) · [Foundation plan](../../001-foundation/plan.md)

Keep health responses minimal. Record request and release IDs, readiness, heartbeat, denied-auth categories, and check-in counts. Verify redaction of request queries at the edge and the application, with particular care around callback codes and state. Test alert delivery. [Foundation operations checks](../../001-foundation/acceptance.md#recovery-and-handoff)

The worker removes expired preview sessions in bounded batches through a scoped database function. Sessions linked to attendance remain subject to the approved participation retention procedure.

Record the staged digest, migration behavior, synthetic phone walkthrough, rollback, and recovery rehearsal before the production approval record. Keep the tested image available for rollback. Use `main` for the approved production release record. The owner handles production commissioning and records its results.
