# Spec 001 implementation plan

**Approved with Spec 001 · 2026-11-25**

The [requirements](spec.md), [acceptance criteria](acceptance.md), and [tasks](tasks.md) govern this plan. Start implementation after approval of Spec 001. Use local fixtures through the provider evaluation, then obtain founder approval of provider choices, costs, and hosted settings.

## Workspace and local runtime

Create the pnpm TypeScript workspace around the three runtime entrypoints. Pin compatible Node.js and pnpm releases, the PostgreSQL image, and the lockfile. Record the pins and local setup in the root README. Draft `AGENTS.md` and `CONSTITUTION.md` from design v0.2 with the feature approval and production authority rules.

| Location | Responsibility |
| --- | --- |
| `apps/web` | Compile a small React and Vite page that exercises the same-origin API and connects to Socket.IO. Use relative URLs and runtime configuration. |
| `apps/api` | Serve the compiled web assets, reserved API and socket routes, [health endpoints](contracts/health.openapi.yaml), and staging tester access. |
| `apps/worker` | Run a separate process that validates configuration, writes the PostgreSQL heartbeat, and handles shutdown. |
| `packages/database` | Own Prisma schema and migrations, database identity preflight, heartbeat access, and disposable provider test fixtures. |
| `packages/config` and `packages/contracts` | Validate runtime settings and keep shared probe and session boundary types aligned with the spec. Add shared UI or domain packages when a caller needs them. |

Build one multi-stage Docker image with the compiled web assets, API and worker outputs, and the migration entrypoint. Run it as a non-root user. Tag one image for local Compose and build a Linux AMD64 image for Render. The web serves the browser app, API, and Socket.IO on one origin. The worker uses its own command in the same image. [Render image requirements](https://render.com/docs/deploying-an-image#image-requirements)

The planned local commands are `pnpm install --frozen-lockfile`, `docker compose build web`, `docker compose up -d --wait postgres`, `docker compose run --rm migrate`, and `docker compose up -d --wait web worker`. Compose initializes the disposable local binding with synthetic settings. The planned local web URL is `http://127.0.0.1:3000`. Document the root scripts `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`, and `pnpm build` so they run consistently in development and CI.

## Configuration, database, and operations

Load validated settings for the expected environment and database binding, internal database URL, expected and configured auth issuer and audience, and allowed web origin. Configure expected identifiers separately from connection credentials. Reject missing or mismatched identifiers in both runtime entrypoints and the migration preflight. Hosted configuration rejects local fixture auth. Use an explicit [database marker and heartbeat schema](data-model.md).

Use `/health/ready` for Render's HTTP health check. Liveness is process-only. Readiness requires a valid runtime binding and a bounded database check, with a proposed two-second timeout. Keep worker health separate from API readiness so a worker interruption does not take the entire web process out of service. Observe worker freshness separately with the proposed 15-second heartbeat and 60-second stale threshold. Release checks identify the new worker by process identity and source revision. [Render health checks](https://render.com/docs/health-checks)

The migration runner first verifies the target and then uses the pinned Prisma forward migration command. The web pre-deploy command is the sole hosted entrypoint for applying it. Serialize releases and validate a clean database, an upgrade with existing rows, and an idempotent retry. Expand the schema before app changes and retain compatibility during rollout and rollback. Migration commands and the smoke check use the schema revision recorded in the release manifest. [Prisma 7 migration workflows](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production)

Set distinct database roles for runtime, migrations, and provisioning the marker. Scope DDL to the application schema and keep marker changes under the provisioning role. Give the worker its own runtime credential. Budget connections for both services, the migration, and overlapping instances during rollout. Verify which secrets the selected Render hook and web start process receive. If the hook requires service-scoped migration credentials, record that exposure and obtain the founder's approval of the grants and delivery mechanism before provisioning. [Render pre-deploy execution](https://render.com/docs/deploys#pre-deploy-command) · [Render environment configuration](https://render.com/docs/configure-environment-variables)

Use structured logs with environment, component, source SHA, request or operation ID, outcome, and duration. Redact connection URLs, tokens, cookies, and personal data. Route staging diagnostics to a staging destination. Wire readiness, missing heartbeat, and release failure alerts and document where an operator inspects PostgreSQL capacity and connections. Exercise one synthetic staging failure for alert delivery. Matching, invitation, and other domain signals enter with the features that produce them.

## Provider decisions and tester access

Evaluate the hosting region, Render plans and workspace topology, GitHub plan, private registry, OIDC provider, queue candidate, and monitoring costs, including the design's proposed Sentry error reporting. Record dated pricing, fixed recurring charges, usage assumptions, retention or backup charges, and budget alerts at 50%, 80%, and 100%. Use the selected plans and the two-environment bill of materials in the founder's approval record. Verify that the GitHub plan and actual reviewer roles support the required private-branch checks and approvals. Choose a provenance mechanism that works for a private repository on that plan. [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [GitHub artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations) · [Render pricing](https://render.com/pricing)

Prove separate OIDC tenants and clients, privileged MFA, an identity export path, and a stable verified issuer and subject that Spec 002 can link to a guest with explicit confirmation. Evaluate pg-boss on the proposed PostgreSQL, Node.js, and Prisma versions in a synthetic harness. Insert the fixture state and outbox entry in one transaction. Roll back once, commit once, and restart the relay across an interrupted dispatch. Verify that replay changes the fixture effect once using a unique idempotency key. If the proof fails, record the limitation and resolve the candidate choice with the founder before adoption. [pg-boss transaction adapters](https://github.com/timgit/pg-boss/blob/master/docs/api/adapters.md)

Use a managed OIDC tester login for staging, subject to the provider review. The proposed gate uses a server-validated session with an HttpOnly, Secure cookie, an allowlist keyed by verified issuer and subject, and a strict origin check. Apply it to app routes and Socket.IO handshakes and reconnects. Limit exceptions to status probes and the sign-in flow. Use a test issuer only in local and CI fixtures. Mark staging pages as no-index and route staging notifications to the designated tester allowlist or sink. The shared token verifier enforces the approved issuer, audience, signature, and expiry. Spec 002 adds attendee and organizer sessions. [Render WebSockets](https://render.com/docs/websocket)

## CI, staging, and release evidence

Use protected `staging` for integration and protected `main` for the approved release record. Run PR checks without publishing or deploy credentials and pin actions to commit SHAs. Build an image for PR scanning without publishing it. The trusted staging workflow publishes the image from the reviewed `staging` commit and records checks, SBOM, and build provenance. Scope registry writes to that workflow and use environment-specific pull credentials. Configure scan policies as part of the reviewed CI setup.

| Release record field | Verification |
| --- | --- |
| Staged commit SHA and Git tree ID | Resolve the commit and tree from the reviewed staging ref and compare them with the trusted build input for the candidate. Main records the approved release and its link to that source tree. |
| Registry repository and SHA-256 digest | Pin the deployable Linux AMD64 image manifest digest. Resolve the platform manifest first if the registry returns an image index. Bind the build provenance and SBOM to the image and retain the active and last verified rollback images. |
| Migration revision | Identify the schema migration expected at readiness and record how the prior apps remain compatible. |
| CI and staged evidence | Include checks and scan results, both Render deploy IDs and resolved digests, migration and smoke results, and worker heartbeat evidence. |
| Approval and result | Record the exact verified manifest and its checksum, owner approval, target, and subsequent deploy or rollback results. |

Serialize the staged deploy per environment. Run the web deploy with the single pre-deploy migration command. Wait for its success and readiness before releasing the worker on the identical digest. Use staging service-scoped deploy hooks or a verified staging-only credential. If a hook cannot read deployment status, the authorized staging operator reads the result from the dashboard before continuing. Verify the resolved image digest from both deploy records and retain the smoke output. Run a staging-only failed migration rehearsal before a successful release is eligible for promotion. [Render prebuilt image deploys](https://render.com/docs/deploying-an-image) · [Render resolved deploy image fields](https://api-docs.render.com/reference/create-deploy)

## Hosted isolation and owner promotion

After provider and budget approval, commission staging and production boundaries with distinct auth tenants, databases, secrets, and monitoring. Use internal database URLs with empty public allowlists. Apply both private isolation settings and production protection in a shared Pro workspace if only the owner can exercise production deployment authority. Use an owner-only production workspace when collaborators need Render deploy access for staging. Store supported settings in an environment-specific Blueprint and document settings applied by the owner. Keep production Blueprint auto-sync off. [Render environment controls](https://render.com/docs/projects) · [Render workspace roles](https://render.com/docs/team-members) · [Render database access rules](https://render.com/docs/blueprint-spec#inbound-ip-rules)

Verify staging and production boundary settings and the staging principal's denied production access without requesting state-changing operations on production. Record the production preflight before first release. Render can start the first deployment during image-backed service creation, so the owner creates the production web and worker only as part of the separately approved release using the staged digest. Where production services are still pending creation, complete service-level authority, token trust, and smoke verification during owner commissioning before the pilot. [Render image-backed service creation](https://render.com/docs/deploying-an-image#setup)

The owner checks the staged manifest, Git tree, digest, and evidence before any production deploy and records approval in the protected release record. Disable branch-triggered production deploys and keep production deploy hooks and credentials out of CI and agent access. The owner deploys the exact staged digest using the same web migration and worker sequence. Record both resolved digests and results. Failed checks halt the rollout. The owner uses the previous verified digest against the compatible schema when rollback is needed.

## Recovery rehearsal and handoff

Rehearse rollback of both staging services to a retained digest. For PITR, write timestamped synthetic checkpoint and outbox records, record the simulated failure time, and restore to a temporary database in staging. Check the chosen point, assign the replacement binding, switch both services, and verify readiness, a fresh worker heartbeat, and safe outbox replay. Measure loss and time through healthy cutover against the design's 15-minute RPO and four-hour RTO. Include the provider's restore point restriction in the timing. Repeat at pilot scale in Spec 010. [Render Postgres recovery](https://render.com/docs/postgresql-backups) · [Render image rollback](https://render.com/docs/rollbacks#registry-hosted-docker-images)

Publish local setup, release, rollback, restore, and incident instructions with the acceptance evidence. A hosted check that depends on the owner's first production release remains tracked in that release record. The foundation handoff should give Spec 002 a verified staging baseline, runtime config boundary, and approved identity provider decision.
