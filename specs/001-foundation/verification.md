# Foundation local verification

**2026-11-25 · codex/001-foundation**

Recorded against Node.js 24.22.3, pnpm 11.25.0, PostgreSQL 18.7, Prisma 7.10.1, and the pg-boss 12.39.0 candidate. Browser tests used the installed Chrome executable. The local image was built for Linux ARM64.

| Scope | Command or procedure | Observed result |
| --- | --- | --- |
| AC-01 and AC-02 | `docker compose config --quiet`, `docker compose up -d --wait postgres`, `docker compose build web`, then `docker compose up -d --wait web worker` after migration | Passed. The clean image build used a frozen lockfile. Both services ran image `sha256:a3eefaed23552cd045d93dcb0e1121c2e8a07fb7479a8a6856368eaa101724c2`. The React page and Socket.IO connected via the NestJS origin. |
| AC-03 and AC-13 local | `docker compose run --rm migrate`, repeat after an applied migration, then run with a mismatched `CATALYST_DATABASE_BINDING` | Passed. The final image safely replayed the migration. The wrong binding exited 1 with `preflight-rejected`. PostgreSQL showed one completed migration. Unit and DB integration tests verified environment, issuer, audience, binding, and DDL permissions. The provider-managed failed rollout remains a staging check. |
| AC-04 | NestJS and real PostgreSQL integration tests plus `docker compose stop postgres` and restart of that disposable service | Passed. During the outage, readiness returned 503 in 43 ms and liveness returned 200. After restart, both returned 200. PostgreSQL recorded a fresh running worker heartbeat and a stale heartbeat from the replaced worker. |
| AC-05 local | `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `pnpm audit --audit-level high --json` | Passed. The final npm advisory result was zero high or critical, two moderate, and one low. Prisma was updated and patched transitive versions of Multer and Effect were pinned. The PR workflow YAML and direct action pins were checked locally. GitHub execution and source and image scans are pending. |
| AC-07 and AC-11 local | `pnpm test:unit` and `pnpm test:e2e` | Passed the synthetic HTTP and socket boundary. Tests cover verified subject, issuer, audience, expiry, unauthorized HTTP and polling, denied WebSocket upgrade, and an authorized browser reconnect. Live MFA and the guest-upgrade provider proof are pending. |
| AC-08 | `pnpm provider:proof` | Passed. A Prisma transaction rolled back the fixture, outbox row, and job together. A committed outbox record survived an interrupted relay and repeated delivery produced one durable effect. |
| AC-12 and AC-15 local | `pnpm test:release` | Passed three manifest tests covering source, staging digest, evidence, and exact owner approval. Provider deploy records and owner commissioning remain pending. |

The final `pnpm test:local` run passed all **17 tests**. The local stack is available at `http://127.0.0.1:3000`.

## Hosted checks awaiting approval

[The provider and budget proposal](providers.md) is ready for founder approval. Hosted acceptance still requires the actual private repository and reviewer policy, Auth0 tester login and tenant proof, environment and owner authority checks, and staged release, image scanning, alert delivery, rollback, and PITR evidence. The registry build and publication workflow follows the approved registry decision. Production commissioning has its own owner approval.
