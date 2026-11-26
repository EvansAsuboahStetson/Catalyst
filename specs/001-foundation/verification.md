# Foundation local verification

**2026-11-25 · codex/001-foundation**

Recorded against Node.js 24.22.3, pnpm 11.25.0, PostgreSQL 18.7, Prisma 7.10.1, and the pg-boss 12.39.0 candidate. Browser tests used the installed Chrome executable. The local image was built for Linux ARM64.

| Scope | Command or procedure | Observed result |
| --- | --- | --- |
| AC-01 and AC-02 | `docker compose config --quiet`, `docker compose up -d --wait postgres`, `docker compose build web`, then `docker compose up -d --wait web worker` after migration | Passed. The clean image build used a frozen lockfile. Both services ran image `sha256:a3eefaed23552cd045d93dcb0e1121c2e8a07fb7479a8a6856368eaa101724c2`. The React page and Socket.IO connected via the NestJS origin. |
| AC-03 and AC-13 local | `docker compose run --rm migrate`, repeat after an applied migration, then run with a mismatched `CATALYST_DATABASE_BINDING` | Passed. The final image safely replayed the migration. The wrong binding exited 1 with `preflight-rejected`. PostgreSQL showed one completed migration. Unit and DB integration tests verified environment, issuer, audience, binding, and DDL permissions. The provider-managed failed rollout remains a staging check. |
| AC-04 | NestJS and real PostgreSQL integration tests plus `docker compose stop postgres` and restart of that disposable service | Passed. During the outage, readiness returned 503 in 43 ms and liveness returned 200. After restart, both returned 200. PostgreSQL recorded a fresh running worker heartbeat and a stale heartbeat from the replaced worker. |
| AC-05 local | `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `pnpm audit --audit-level high --json` | Passed. The final npm advisory result was zero high or critical, two moderate, and one low. Prisma was updated and patched transitive versions of Multer and Effect were pinned. The PR workflow YAML and direct action pins were checked locally. GitHub results are recorded below. |
| AC-07 and AC-11 local | `pnpm test:unit` and `pnpm test:e2e` | Passed the synthetic HTTP and socket boundary. Tests cover verified subject, issuer, audience, expiry, unauthorized HTTP and polling, denied WebSocket upgrade, and an authorized browser reconnect. Live MFA and the guest-upgrade provider proof are pending. |
| AC-08 | `pnpm provider:proof` | Passed. A Prisma transaction rolled back the fixture, outbox row, and job together. A committed outbox record survived an interrupted relay and repeated delivery produced one durable effect. |
| AC-12 and AC-15 local | `pnpm test:release` | Passed three manifest tests covering source, staging digest, evidence, and exact owner approval. Provider deploy records and owner commissioning remain pending. |

The final `pnpm test:local` run passed all **17 tests**. The local stack is available at `http://127.0.0.1:3000`.

## First hosted check-in release preflight

**2026-11-26 · source `be3c370`**

| Scope | Command or procedure | Observed result |
| --- | --- | --- |
| AC-01 and AC-02 image build | `docker build --platform linux/amd64 --build-arg SOURCE_COMMIT=$(git rev-parse HEAD) --tag catalyst-check-in:release-preflight .` followed by `docker image inspect catalyst-check-in:release-preflight` | The frozen install and build passed. Docker reported `linux/amd64` and local image ID `sha256:f495f05b5bf8a0af45beb8e3500f12ad1ba21c895e1949d9ed6cfb475cde5c3e`. The runtime reported `x64` and the embedded source commit matched. |
| AC-03, AC-11 and AC-002-02 local configuration | Ran the packaged Node server inside a disposable container with `docker run --rm --network none --platform linux/amd64` using synthetic configuration and a readiness stub | Production rejected the local demo flag. Staging rejected startup because managed tester sign-in is still pending. In production mode, liveness returned 200, runtime configuration reported the demo disabled, and the organizer, guest, and demo session routes returned 404. Hosted check-in still needs verified organizer sign-in and a hosted HTTPS join origin. |
| AC-05 and AC-06 PR readiness | `git ls-remote --heads origin refs/heads/staging refs/heads/main refs/heads/codex/001-foundation` | At preflight, the app was on `codex/001-foundation` at `be3c370`. `staging` and `main` shared the README-only commit `1973c55`. |

The image build meets the platform requirement for image-backed Render services. The staged build, registry digest, deployment, migration, and recovery evidence remain pending under AC-12 through AC-18. [Render image requirements](https://render.com/docs/deploying-an-image#image-requirements)

## GitHub PR checks

**2026-11-26 · PR #1 into staging**

| Scope | Command or procedure | Observed result |
| --- | --- | --- |
| AC-05 initial PR check | Foundation workflow on `be3c370` | Frozen install, build, lint, typecheck, migration replay, acceptance tests, npm audit, Linux image build, and source secret scan completed. The image vulnerability scan failed. [Initial run](https://github.com/EvansAsuboahStetson/Catalyst/actions/runs/45798735183) |
| AC-01–05 runtime image fix | `docker build --platform linux/amd64 --tag catalyst-check-in:ci-image-fix .` and Trivy 0.70.0 image scan for HIGH and CRITICAL | The original local scan reproduced OS and bundled npm findings. The revised image uses the digest-pinned official Node 24.22.3 Alpine base, a clean production dependency install, and an npm-free runtime. Trivy reported zero high or critical findings. A disposable Compose project passed migration and replay, demo seed and organizer sign-in, readiness, and worker heartbeat. |
| AC-05 replacement PR check | Foundation workflow on `1f12250` | Passed, including frozen install, build, lint, typecheck, acceptance tests, migration replay, dependency audit, source secret scan, and HIGH and CRITICAL image scan. [Passing Foundation job](https://github.com/EvansAsuboahStetson/Catalyst/actions/runs/45802036635/job/139847462946?pr=1) |
| AC-06 protected refs | Inspected GitHub Settings → Branches and Rulesets | The repository had no classic protection rules or rulesets. GitHub displayed that its current plan would leave branch rules unenforced on this private repository. Hosted branch enforcement remains pending. |

## Solo staging review

**2026-11-26 · FND-03 and AC-06**

The founder approved the [solo staging review](spec.md#solo-staging-review) while they are the sole contributor. On PR #1 at `1f12250`, GitHub showed all checks passed, no conflicts, and an enabled **Merge pull request** button targeting `staging`. The owner reviews and merges through the PR after recording the passing check.

`pnpm test:release` passed all three tests for exact owner approval and staged release evidence. The amendment changes documentation and the manual staging review process. The PR workflow still runs the application checks on new commits to the feature branch.

## Hosted checks awaiting approval

The provider and budget proposal is ready for founder approval. The private GitHub repository was verified when the initial branches were pushed. Hosted acceptance still requires the reviewer policy, managed tester login and tenant proof, environment and owner authority checks, and staged release, image scanning, alert delivery, rollback, and PITR evidence. The registry build and publication workflow follows the approved registry decision. Production commissioning has its own owner approval. [Provider and budget proposal](providers.md)
