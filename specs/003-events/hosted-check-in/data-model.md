# Hosted check-in data changes

| Record | Proposed use |
| --- | --- |
| `external_identity`, `app_user`, `organization_membership` | Operator enrollment links a verified issuer and subject to an existing app user and organization. The login path checks active membership and account status. Tester enrollment is separate from organization membership. |
| `managed_auth_attempt` | Five-minute, purpose-bound transaction with hashed browser token and state, nonce, PKCE verifier, and the staging tester binding for organizer login. Consume once and clear expired attempts when sign-in starts. |
| `staging_tester_session` | Eight-hour opaque credential with a stored digest, verified issuer and subject, expiry, and revocation. The server checks current allowlist status. Staging organizer credentials are bound to the tester session that initiated organizer sign-in. |
| `organizer_session`, `join_invitation`, `guest_session`, `attendance`, `audit_entry` | Reuse existing records and scoped transactions. Use the stored policy version to identify the accepted notice. Preserve expiry, revisions, duplicate join semantics, and attendance revocation. Expose the attendance reference in the guest's authenticated confirmation and authorized operations. |

Use separate databases and credential material per environment. Verify additive migrations on a clean install, a populated upgrade, and forward replay. Rehearse the approved cleanup and its restore procedure before admitting real guests. [Foundation data boundaries](../../001-foundation/data-model.md) · [Event data model](../data-model.md)
