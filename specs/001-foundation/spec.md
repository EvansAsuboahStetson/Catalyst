# Spec 001 Foundation

**Founder-approved · 2026-11-25**

[Catalyst design v0.2](../../docs/architecture/catalyst-design.md) is the approved baseline. Foundation establishes how developers run Catalyst locally, how a reviewed image reaches staging, and how the owner verifies that the same image can be promoted and recovered. Spec 002 will build identity and organizations on that baseline.

## User stories

- A developer can verify a fresh checkout against PostgreSQL and run the same checks CI uses.
- A release operator can deploy one tested image to staging, see which web and worker revisions are running, and recover from a failed release.
- A staging tester can open the browser application and establish a socket session with a staging identity.
- The founder can review the provider costs, environment boundaries, and staging evidence for the exact release they authorize.

## Requirements

Each Foundation requirement maps to the approved design and has explicit [acceptance criteria](acceptance.md).

| ID | Requirement | Design basis |
| --- | --- | --- |
| FND-01 | Pin the Node.js, pnpm, and PostgreSQL versions and commit a frozen workspace lockfile. Provide documented commands for a fresh local setup and builds. Run compiled React, the NestJS API and Socket.IO, and a separate worker process with PostgreSQL. The web and worker use a single built image with separate entrypoints. | §5 architecture and repository, G5 |
| FND-02 | Validate environment, database binding, and auth trust settings before serving application traffic or running migrations. Expose minimal liveness and readiness responses. Have each worker instance write a current heartbeat. Report startup, deploy, and dependency failures through structured, redacted diagnostics. | §5 architecture, §6 operations, §7 privacy, G4–G5 |
| FND-03 | Require reviewed changes and passing checks on the private repository's `staging` and `main` branches. Run frozen install, lint, typecheck, unit, database integration, browser, migration, and scan checks on PRs. Give PR validation read-only repository access and keep deployment credentials in trusted staging release or owner contexts. | §6 delivery and release, §9 development contract, G5 |
| FND-04 | Verify managed OIDC tenant separation, privileged MFA, identity exportability, and a guest upgrade path. Prove queue compatibility with the selected PostgreSQL and Prisma versions and transaction and retry behavior before adopting a library. Estimate fixed and usage-based costs for both environments and obtain approval of providers, plans, and budget before persistent provisioning. | §5 secondary providers, §6 costs, §10 Spec 001 check 1, G3–G5 |
| FND-05 | Use exactly two persistent hosted environments, staging and production. Isolate their databases, services, credentials, auth tenants, monitoring, and notification routes. Disable public database access and restrict staging browser and socket access to authorized testers using synthetic data. | §6 staging and production, §7 trust, §10 Spec 001 check 2, G4–G5 |
| FND-06 | Build and scan a single immutable image from a reviewed staging commit. Record its source, digest, schema revision, tests, SBOM, and provenance. Deploy that digest to the staging web and worker. Run forward migrations through the web pre-deploy command and release the worker after migration succeeds. Verify both running revisions and staging smoke results. | §6 delivery and release, §10 Spec 001 check 4, G5 |
| FND-07 | The owner approves the exact staging manifest and controls all production deploys, rollbacks, and Blueprint sync. Promote the staged digest after verifying the source tree and evidence. Keep production deploy credentials and hooks outside CI. Disable branch-triggered production deploy and Blueprint auto-sync. | §6 delivery and release, §9 authority, §10 Spec 001 check 3, G4–G5 |
| FND-08 | Rehearse application rollback to a retained digest on a compatible schema and a PostgreSQL point-in-time restore using staging data. Measure data loss and recovery time through healthy web and worker cutover. Record results, alert delivery, and operator steps for later releases. | §6 operations, §10 Spec 001 check 5, G5 |

## Solo staging review

The founder approved this procedure on 2026-11-26 while they are the sole contributor. Before merging a feature PR into `staging`, the owner reviews the current diff, confirms that `Foundation checks` passed for that PR revision, and records the reviewed head commit and passing check run in the PR conversation. The owner then merges through the PR.

Configure `staging` to require a pull request and `Foundation checks` with zero required approving reviews. If the GitHub plan cannot enforce private branch rules, the owner follows the same review and check procedure manually for staging integration and records branch enforcement as pending for hosted acceptance.

Reinstate an independent approving review for `staging` when another person starts contributing. The `main` release path requires an independently reviewed PR, passing checks, and the owner's exact manifest approval under FND-07.

## Feature boundaries

The Foundation web page is a small same-origin browser smoke surface. The worker proves connectivity, shutdown, and heartbeats. Staging tester authorization protects the deployed application and is separate from attendee and organizer authorization in Spec 002. Use synthetic test fixtures for provider and outbox proofs. Spec 006 owns the runtime matching queue and domain outbox. Event workflows, guest participation, safety actions, and reconnection follow their own feature specs.

Local development and CI use disposable local or runner databases. Each persistent Render environment uses a paid web service, paid worker, and separate paid PostgreSQL instance. A shared Pro workspace requires demonstrably owner-only production controls and private isolation. If collaborators need Render deploy access for staging, production uses an owner-only workspace.

## Failure behavior

- Missing or mismatched binding configuration prevents application traffic, worker work, and migrations. A running web instance can remain live during a transient database failure while readiness reports unavailable.
- Invalid tester credentials receive an access denial for protected HTTP and socket traffic. Synthetic tests cover an incorrect issuer or audience and an expired session.
- A migration error, failed smoke check, missing evidence, or digest mismatch stops the affected release. Migrations are forward-only during an application rollback. An unresolved recovery shortfall stays open for founder review before pilot acceptance.

## Approvals and deliverables

Founder approval of this draft authorizes the Foundation implementation described in the [plan](plan.md) and [tasks](tasks.md). Provider choices, workspace and region selections, infrastructure spending, and consequential security decisions require separate approval before they are applied. An owner-approved exact release manifest is required before the first production application deploy.

The [data model](data-model.md) and [health contract](contracts/health.openapi.yaml) define the initial persisted state and public probe responses. The acceptance record will identify the commands run, observed results, authorized operators, and any pending checks. Staging acceptance and owner-controlled production verification have separate evidence.
