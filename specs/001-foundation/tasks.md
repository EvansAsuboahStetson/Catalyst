# Spec 001 implementation tasks

**Approved with Spec 001 · 2026-11-25**

Task IDs map to [requirements](spec.md) and [acceptance checks](acceptance.md). The [verification record](verification.md) tracks observed results. Run local verification before hosted work. Use only the approved role and environment for provider checks.

### T01 Workspace and developer workflow

- **Depends on** Spec 001 approval. **Covers** FND-01, AC-01.
- Create the pnpm workspace, compatible Node.js and pnpm pins, lockfile, and local setup instructions. Draft the root agent instructions and constitution from design v0.2. Establish the feature branch and PR review flow.
- **Verify** `pnpm install --frozen-lockfile` in a fresh checkout. Confirm the tool versions match the documented pins and the lockfile has no diff.

### T02 Database binding and migration

- **Depends on** T01. **Covers** FND-02 and FND-06, AC-03 and AC-13.
- Add the local PostgreSQL Compose service and binding bootstrap. Implement the shared preflight, Prisma schema, heartbeat migration, and forward-only `pnpm db:migrate` runner. Cover empty database, existing rows, safe retries, and wrong-target rejection.
- **Verify** `docker compose up -d --wait postgres`, `pnpm db:migrate` twice with the local config, then `pnpm test:integration`. Check the rollback and wrong-target cases in disposable databases.

### T03 Web service, worker, and image

- **Depends on** T02. **Covers** FND-01 and FND-02, AC-01–AC-04.
- Serve the React smoke page, health responses, and socket connection from NestJS. Implement runtime config, worker heartbeat and shutdown, and structured log redaction. Build a single image and define its web, worker, and migration commands in Compose.
- **Verify** `pnpm build`, `docker compose build web`, `docker compose run --rm migrate`, and `docker compose up -d --wait web worker`. Compare image IDs with `docker compose images web worker`. Check `curl --fail --silent --show-error http://127.0.0.1:3000/health/ready` and run `pnpm test:unit`, `pnpm test:integration`, and `pnpm test:e2e` for DB failure, stale heartbeat, and same-origin socket behavior.

### T04 Provider evaluation and budget

- **Depends on** T02. **Covers** FND-04, AC-07–AC-09.
- Evaluate managed OIDC and the queue candidate against the pinned stack and synthetic fixtures. Document provider, region, workspace topology, plan, private registry, monitoring, and costs for both environments. Present any migration-secret exposure for founder review. Record the approval before persistent provisioning.
- **Verify** `pnpm provider:proof` for the local queue and verified-identity fixtures. Review official provider plan and capability evidence plus the dated cost estimate. Confirm real tenant controls during T08 and T09 using approved provider resources.

### T05 Staging tester authorization

- **Depends on** T03 and T04, including approval of the identity provider. **Covers** FND-02 and FND-05, AC-03 and AC-11.
- Add the same-origin browser and socket gate using the selected identity provider. Cover allowed and denied testers, issuer and audience mismatch, expired sessions, and reconnects. Limit test issuer use to local and CI.
- **Verify** `pnpm test:unit` and `pnpm test:e2e` against the synthetic auth fixture. Confirm that unapproved and expired sessions cannot reach protected routes or complete a socket handshake.

### T06 Pull request checks

- **Depends on** T03 and T05. **Covers** FND-03, AC-05 and AC-06.
- Add read-only PR workflows with pinned actions and required checks. Include local-equivalent validation, disposable database migrations, browser tests, and secret, dependency, and container scans. Record the required check names for branch configuration.
- **Verify** `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`, and `pnpm build`. After the repository is enabled in T08, record a PR run and a deliberately failing required check that prevents merging.

### T07 Staged build and release verification

- **Depends on** T06. **Covers** FND-06 and FND-07, AC-12 and AC-15.
- Add the trusted staging build and registry publication workflow. Attach SBOM and provenance evidence. Implement a manifest verifier for the reviewed source tree, exact image digest, migration revision, and trusted staging evidence. Document staging-only credential scopes and the owner promotion procedure.
- **Verify** `pnpm test:release` against a complete fixture and fixtures with missing approval or evidence, mismatched source, and mismatched digest. The verification command `pnpm release:verify --manifest "$CATALYST_RELEASE_MANIFEST"` must exit nonzero for an invalid promotion candidate.

### T08 Hosted setup and access preflight

- **Depends on** T04, T06, and T07, with founder approval of providers, plans, and budget. **Covers** FND-03, FND-04, FND-05, and FND-07, AC-06, AC-09, AC-10, and AC-14.
- Configure the private repository branches, Render workspaces and environment boundaries, databases, auth tenants, staging credentials, and monitoring. Use provider settings and approved Blueprint definitions. The owner controls production settings and records the preflight. The staging release in T09 creates the staging application services as needed.
- **Verify** the required review and check settings on both branches and record the CI check outcome from T06. In Render, verify the empty database allowlists, private isolation, owner-only production access, and disabled production auto-sync and branch-triggered deploys. Check the real auth tenant and staging principal scopes. Record denied access and scope evidence without triggering production changes.

### T09 Staging release and failure rehearsal

- **Depends on** T07 and T08. **Covers** FND-02, FND-05, FND-06, and FND-07, AC-04 and AC-10–AC-15.
- Establish an initial verified staging digest and a compatible successor. Deploy web and worker by digest in order, verify provider records, and exercise the failed migration and retry paths using synthetic staging data. Test isolation, tester access, reconnect, and the approval procedure using the actual staging manifest.
- **Verify** `pnpm smoke:staging` for readiness, browser, and socket behavior and `pnpm release:verify --manifest "$CATALYST_RELEASE_MANIFEST"` against the staged evidence. Inspect both resolved image digests, migration history, and the new worker heartbeat. Complete the database access and auth trust checks in AC-10.

### T10 Staging rollback, restore, and runbooks

- **Depends on** T09. **Covers** FND-08, AC-16–AC-18.
- Rehearse paired application rollback and a point-in-time restore into a temporary staging database. Rotate the binding for cutover and reconcile the synthetic outbox. Publish release, rollback, restore, and incident runbooks with measured results and alert routing.
- **Verify** `pnpm smoke:staging` after rollback and after restore cutover. Compare restored markers and outbox outcomes with the recorded fixture history. Record resolved deploy digests, RPO, RTO, staged alert delivery, and any shortfall that needs resolution before the pilot.

### T11 Foundation sign-off and production readiness

- **Depends on** T08–T10. **Covers** FND-07 and FND-08, AC-14–AC-18.
- Submit the traceable acceptance record, provider and budget approvals, staged release evidence, runbooks, and production preflight for founder sign-off. Hand the verified foundation and identity provider decision to Spec 002. The owner records service-level checks during separately approved first production commissioning.
- **Verify** `pnpm release:verify --manifest "$CATALYST_RELEASE_MANIFEST"` and compare recorded results to each acceptance ID. Record any production commissioning checks still due and who owns them. Owner approval of the exact manifest precedes starting production services on the staged digest.
