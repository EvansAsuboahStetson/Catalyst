# Catalyst

The local demo lets an organizer create an event and a guest check in on the same computer. See the [approved design](docs/architecture/catalyst-design.md), [identity spec](specs/002-identity/spec.md), and [event check-in spec](specs/003-events/spec.md). The [Foundation](specs/001-foundation/spec.md) smoke page reports database readiness and a same-origin socket connection.

## Local setup

Use Node.js from `.node-version`, pnpm from `package.json`, and Docker Compose. The local Compose project is `catalyst-foundation`. PostgreSQL binds to loopback on port 55432 and the web service binds to port 3000. `.env.example` contains disposable local values. Use separate managed credentials in hosted environments.

```sh
pnpm install --frozen-lockfile
docker compose config --quiet
docker compose up -d --wait postgres
docker compose build web
docker compose run --rm migrate
docker compose up -d --wait web worker
curl --fail --silent --show-error http://127.0.0.1:3000/health/ready
```

Open `http://127.0.0.1:3000` for the smoke page. The preflight checks the database marker before migrations and at startup. Compose creates the local marker and roles when it initializes a new database volume.

## Try the local event demo

After the local setup above, enable the demo and seed the synthetic organizer and organizations. The configuration command creates an ignored secret file and reuses it on subsequent runs.

```sh
pnpm demo:configure
docker compose --env-file .catalyst-local/demo.env run --rm demo-seed
docker compose --env-file .catalyst-local/demo.env up -d --wait web worker
```

1. Open [Organizer](http://127.0.0.1:3000/organizer), choose **Sign in as demo organizer**, and select **New event** under **Demo Organization**.
2. Choose **Use demo values**, approve the public meeting point, enable **Conversation starter**, and save the draft.
3. Select **Publish**, **Open check-in**, then **Issue guest link**. Copy the link into a private window on the same computer.
4. Enter a display name, complete both consent checkboxes, and select **Join and check in**. Reload to see the saved confirmation. Select **Refresh event** in the organizer window to see the updated count.

The demo runs with Docker and loopback URLs. It needs no hosted services or provider accounts.

## Local verification

Run against the Compose database above. Install the test browser once with `pnpm exec playwright install chromium`. To use an existing Chromium browser, set `CATALYST_PLAYWRIGHT_EXECUTABLE` to its executable path.

```sh
pnpm build
pnpm lint
pnpm typecheck
pnpm db:migrate
pnpm test:local
```

For a local Compose volume initialized before Spec 006, provision the queue schema once before running migrations. Fresh volumes already have it.

```sh
docker compose exec -T postgres psql -U catalyst_owner -d catalyst \
  -c 'CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION catalyst_migrator'
```

The Foundation integration and provider suites use temporary synthetic records. The demo and hosted check-in integration suites create disposable local databases. Browser tests use separate ports for the signed Foundation fixture and the organizer-to-guest demo. See the [hosted settings and acceptance plan](specs/003-events/hosted-check-in/plan.md) for staging identity and deployment requirements.

See the [Foundation acceptance results](specs/001-foundation/verification.md) and [demo acceptance results](specs/003-events/verification.md) for the executed commands and results.

The read-only release verifier takes `--manifest`, `--evidence`, and `--approval` files, or the corresponding `CATALYST_RELEASE_MANIFEST`, `CATALYST_STAGING_EVIDENCE`, and `CATALYST_RELEASE_APPROVAL` environment variables. Set `CATALYST_RELEASE_OWNER` to the owner identity from the protected release record. Use evidence and approval from their trusted sources. The verifier compares the commit and tree to `origin/staging` and checks that both staging deployments and the owner approval refer to the same manifest. [Release plan](specs/001-foundation/plan.md) · [Provider and spending proposal](specs/001-foundation/providers.md)
