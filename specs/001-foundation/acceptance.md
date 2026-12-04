# Spec 001 acceptance criteria

Run local and CI checks with a clean workspace and disposable PostgreSQL. Run hosted checks after the founder approves providers, plans, and budget. Use synthetic data in staging. Store the requirement ID, command or operator procedure, expected and observed result, date, and evidence link or artifact ID for each check.

## Workspace and runtime

**AC-01 · FND-01 · Fresh checkout.** From the documented toolchain pins and a new checkout, a frozen install succeeds without editing the lockfile. The documented Compose and migration commands start PostgreSQL, web, and worker using local configuration. Build and test commands work without hosted credentials. Record the tool versions and command exits.

**AC-02 · FND-01 · Same-origin image.** Load the compiled React page from the NestJS origin and open its Socket.IO connection to that origin in Playwright. Verify that the web and worker are started from the same local image ID with their respective entrypoints. The browser uses runtime configuration and relative paths. Capture the browser test and Compose image IDs.

**AC-03 · FND-02 · Configuration and database binding.** Start each entrypoint with a missing binding, another environment's database URL or marker, a mismatched auth issuer or audience, and a CI test issuer in hosted configuration. Startup or the migration preflight rejects each bad input before serving protected traffic, writing worker state, or applying schema changes. Repeat with valid local configuration and verify success. Capture exit status or readiness outcome and the unchanged database state from the negative cases.

**AC-04 · FND-02 · Probes, heartbeat, and shutdown.** With a healthy database and matching config, the web process serves the [health contract](contracts/health.openapi.yaml). Disconnect PostgreSQL after startup. Liveness remains 200, readiness returns 503 within the proposed two-second probe deadline, and the worker's last heartbeat becomes stale by 60 seconds. On recovery, readiness and heartbeat freshness return. Stop the worker and check that the stopped instance ceases updating its heartbeat. Verify that public probe bodies contain only status and diagnostic logs omit fixture secrets. Capture responses, heartbeat timestamps, and redacted logs.

## CI and provider fit

**AC-05 · FND-03 · Required PR checks.** A PR runs frozen install, lint, typecheck, unit, PostgreSQL integration, Playwright, migration validation, and secret, dependency, and image scans. A controlled failing check blocks merge. Migration validation covers empty and previously migrated disposable databases. Inspect the run to confirm read-only PR permissions, SHA-pinned actions, and absence of staging deploy or production credentials.

**AC-06 · FND-03 · Protected refs.** Verify that the private repository requires PRs and passing checks for both `staging` and `main`, with direct pushes subject only to the authorized, audited break-glass policy. For `staging`, verify the owner review record and passing `Foundation checks` on the exact PR revision under the [solo staging procedure](spec.md#solo-staging-review), or an independent approving review when that procedure ends. Verify an independent approving review for `main`. Confirm that a PR run cannot publish or deploy and that a reviewed staging commit is eligible for the trusted release workflow. Save the review evidence, branch settings, and check results. Record any missing GitHub enforcement as pending for hosted acceptance.

**AC-07 · FND-04 · Managed identity.** Record the candidate provider's isolated tenant and client configuration, privileged MFA enforcement, and supported identity export. Use synthetic identities to prove the selected issuer and audience are enforced. Demonstrate that a verified subject can be associated with an explicitly confirmed guest upgrade in a fixture. Spec 002 uses that verified identity to implement transactional guest data migration. Record capabilities, gaps, and proof results for the founder's provider decision.

**AC-08 · FND-04 · Queue compatibility.** Run the synthetic harness with the selected PostgreSQL, Node.js, Prisma driver, and queue versions. A rolled-back write leaves no fixture record, outbox row, or job. A committed entry survives interruption before dispatch. Interrupt again after dispatch and before acknowledging the outbox row. The relay retries, and repeated handler delivery yields one durable fixture effect. Capture results and the founder-approved decision to adopt, defer, or replace the candidate. Adoption requires a passing proof.

**AC-09 · FND-04 · Cost approval.** Record dated pricing and usage assumptions for both Render environments, GitHub and CI, the registry, identity, monitoring, and backup or restore costs. Identify the region, tiers, and workspace topology used for the estimate. Founder approval of the selected providers, plans, and budget precedes persistent provisioning.

## Hosted boundaries

**AC-10 · FND-05 · Isolation.** Verify the two persistent environments and distinct database, secret, auth, monitoring, and notification settings. A staging service cannot establish a PostgreSQL session to the production database on the private network. The public database allowlists are empty, with external PostgreSQL access denied for both. The staging principal lacks production tenant administration, and staging tokens fail verification with production issuer and audience settings. Record provider settings and redacted connection and token-verifier results. Confirm production startup enforcement when the owner commissions the service.

**AC-11 · FND-05 · Staging tester access.** An allowlisted tester can open the browser app and establish a same-origin Socket.IO session. Unauthenticated, expired, and unapproved testers cannot read protected app routes or open a socket. Test a reconnect with an expired session and cover the enabled polling and WebSocket transports. Health probes remain usable for the host. Check no-index behavior, synthetic test data, and notification routing to the staging allowlist or sink.

## Deploy and promote

**AC-12 · FND-06 · Staged digest and migration.** Build a reviewed staging commit once, publish by immutable digest, and attach the test results, SBOM, provenance, and migration revision. The web pre-deploy runs the migration before stage readiness. Release the worker after the migration succeeds. Verify the resolved digest independently in both Render deploy records and confirm web readiness, a new worker heartbeat, browser load, and socket reconnect. Capture the manifest, both deploy IDs, and smoke output.

**AC-13 · FND-06 · Migration failure and retry.** A controlled staging migration failure stops the candidate web rollout and the corresponding worker deployment. The previously verified release remains healthy. Replaying a successful forward migration leaves one application of each migration and retains existing fixture rows. Verify the old web and worker against the expanded schema while testing the mixed-revision interval.

**AC-14 · FND-07 · Production authority.** A staging-only human or CI principal lacks production deploy, rollback, and Blueprint sync authority. Verify the configured workspace and resource access boundary for dashboard users and automation, and record provider authorization evidence without triggering live production changes. Verify that production hooks are owner-held, CI cannot access them, and production branch deploy and Blueprint auto-sync are disabled. If the services are awaiting the first owner-approved deploy, record the preflight evidence and complete service-level checks at commissioning.

**AC-15 · FND-07 · Exact approval.** Rehearse the owner promotion procedure with a verified staging manifest. A missing approval, non-staged digest, changed source tree, or inconsistent evidence is rejected before a deploy request. The passing rehearsal identifies the owner, manifest, source tree, staged commit, and exact registry digest. Main records the approved release. The first production deploy requires separate owner approval, with the actual resolved web and worker digests recorded during commissioning.

## Recovery and handoff

**AC-16 · FND-08 · Application rollback.** Retain the previous staged digest and rehearse web and worker rollback using that exact digest and the current compatible schema. Verify both resolved revisions, readiness, a fresh heartbeat, and browser and socket smoke checks. Confirm the migration history is unchanged by rollback and record the rollback results and playbook.

**AC-17 · FND-08 · Database restore.** Write a timestamped sequence of committed synthetic markers and outbox entries before a simulated failure. Restore staging PostgreSQL to a temporary database at a recorded point. Verify restored markers, assign the new binding, cut over both services, and reconcile pending fixture outbox work without a duplicate durable effect. Calculate recovery point loss as the failure time minus the latest contiguous restored marker at or before failure. Measure recovery time from failure through healthy cutover. Compare with 15 minutes and four hours respectively. Record the results and resolve any target shortfall before pilot acceptance.

**AC-18 · FND-08 · Operations handoff.** Demonstrate a staging alert for a failed readiness, stale heartbeat, or failed release and verify it reaches the designated staging destination. Record where operators inspect database pressure, deploy status, and logs. Verify that the local setup, release, rollback, restore, and incident instructions are usable by a second operator or on a clean walkthrough.

## Sign-off

Foundation handoff includes the passing local and CI results, approved provider and budget decisions, staged deploy and recovery evidence, and production authority preflight. Track service-level commissioning evidence under the owner's first production release. Record skipped checks and recovery shortfalls as open items with an owner and resolution. Complete the applicable production checks and resolve recovery target shortfalls before pilot acceptance.
