# Spec 008 verification

## Original safety and moderation rollout

PR #18 was based on staging commit `aa2a948` and merged into staging as `0278c1c`. Local checks used Node.js 24.22.3, pnpm 11.25.0, Chromium, and synthetic disposable PostgreSQL 19.0 databases. The Docker-backed PostgreSQL 18.7 run is left to Foundation PR CI.

| Check | Result |
| --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed. |
| Migration and Prisma | Fresh fixture migrations and migration replay over the pre-upgrade fixture passed within the integration suite. Prisma Client generation passed. |
| `pnpm test:local` | Passed. The integration tests exercise block reconciliation, reciprocal unblock, report replay, event moderation permissions, and deletion with a retention hold. Browser tests exercise report submission, block and unblock, and organizer viewing. |
| Foundation PR and hosted staging | PR #18 passed Foundation CI and merged. Full hosted walkthrough evidence is pending. |

For the hosted walkthrough, use a synthetic event and two separate guest sessions. Start an activity, submit a report, and block a crew peer. Verify that the affected activity closes with neutral wording. Unblock privately, then check that the report remains visible only to the organizer and explicitly assigned moderation staff. Check a reciprocal block separately. Use made-up names and report text.

## Organizer guest lookup

PR #19 is based on staging commit `0278c1c`.

- AC-008-11 passed in the hosted integration fixture. The owner and assigned staff with revoke permission found the active check-in. A guest, another organization’s owner, and staff with moderation permission alone were denied. The test also checked CSRF, event isolation, literal name matching, and removal from results after revocation.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test:local` passed. The local suite ran 23 unit and health tests, 35 integration tests, 9 browser tests, 1 provider proof, and 3 release tests. An earlier integration run used stale compiled server output and passed after rebuilding.
- The updated Playwright walkthrough passed with `pnpm exec playwright test --config playwright.demo.config.ts -g 'walk from organizer draft'`. It enables the hosted UI for one browser page against the disposable local API and verifies name search, check-in time, dismissing confirmation, revoking the selected guest, and empty results after revocation. It also verifies that the standard demo hides the lookup.
- Foundation CI for the updated PR and the hosted staging walkthrough are pending.

## Revoked guests in block controls

- AC-008-12 reproduced in Playwright with one Block button after revocation. After rebuilding, the browser test passed and submitted a report about the revoked peer. Integration also confirmed a new block is denied while a report succeeds.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `git diff --check`, and `pnpm test:local` passed. Foundation CI and hosted staging verification are pending.
