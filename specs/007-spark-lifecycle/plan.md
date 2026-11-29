# Spec 007 implementation plan

Use the latest staging base and a dedicated feature branch. Follow the approved behavior in the [product spec](spec.md). Use the [code map](README.md#code-map) to locate existing paths.

| Order | Work | Acceptance |
| --- | --- | --- |
| 1 | Add the migration, update runtime grants and schema, and test replay against pre-upgrade data. Keep the legacy confirmed path covered. | AC-007-08 |
| 2 | Wire final acceptance to arrival timing. Add arrival, completion, and withdrawal mutations under the existing event lock and idempotency rules. Add organizer cancellation and audit evidence. Publish the implemented API contract alongside the existing contracts. | AC-007-01–04, AC-007-09 |
| 3 | Extend reconciliation and shared release paths for arrival and finish expiry, restart, pause, closure, and safety invalidation. Verify that matching occupancy and crew-version consumption agree with persisted state. | AC-007-03–08 |
| 4 | Connect the guest flow to canonical status. Render waiting, the shared prompt, and terminal outcomes. Preserve the caller’s progress through reloads and reconnects. | AC-007-01–03, AC-007-05, AC-007-07 |
| 5 | Run local and CI checks and collect two-browser staging evidence for the exact candidate. Record anything pending and its reason. | AC-007-01–09 |

## Local checks

Follow the [repository setup](../../README.md) for Node, pnpm, Compose, and disposable fixtures. Use a fresh fixture and a separate pre-upgrade fixture for migration coverage.

```sh
pnpm install --frozen-lockfile
docker compose config --quiet
docker compose up -d --wait postgres
pnpm db:migrate
pnpm db:migrate
pnpm lint
pnpm typecheck
pnpm build
pnpm exec playwright install chromium
pnpm test:local
```

Use the [Foundation PR workflow](../../.github/workflows/foundation-pr.yml) for CI. Record the candidate SHA, commands, results, and acceptance coverage in [verification.md](verification.md).

## Staging walkthrough

Use the [staging organizer](https://catalyst-free-staging-zrjc.onrender.com/organizer) and the [hosted check-in plan](../003-events/hosted-check-in/plan.md). Verify the candidate and migration on the authorized staging path before collecting evidence.

1. Create a synthetic event whose scheduled hours cover the test. Enable Conversation starter. Use an approved area with a confirmed accessible route, room for two, and enough remaining time. Publish, open check-in during the scheduled event, and issue the guest link.
2. Use two independent browser contexts with synthetic identities. Check both guests in, open overlapping Social Windows, form a locked crew, and have both guests consent. Accept the same offer from both sessions.
3. Verify both see the destination and the arrival deadline. Submit arrival from one guest and reload. Submit arrival from the other guest and verify both see the same prompt. Mark done from one guest, reload, and then mark done from the other. Verify both show completion.
4. Use a separate synthetic event for a no-show. Withhold one arrival and confirm the resulting abandonment. Use the local database suite to prove release and retry behavior.
5. Record the staged revision, web and worker evidence where applicable, and outcomes. Use synthetic screenshots and omit guest links, session credentials, and group codes from shared evidence.

Production release belongs to the owner under the [release plan](../001-foundation/plan.md).

## Staging rollout and rollback

Apply the migration before launching the Spec 007 API. Schedule the rollout outside live events and verify there are no active matching reservations before allowing the old and new builds to overlap. The migration preserves legacy offer values and permits the previous app to write legacy rows. The previous matcher does not count `IN_PROGRESS` reservations. Before reverting to it, use the Spec 007 build to close or drain unfinished activities and verify their holds and reservations were released. Keep the additive migration in place during a code rollback.
