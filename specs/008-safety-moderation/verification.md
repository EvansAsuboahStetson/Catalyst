# Spec 008 verification

The feature branch was cut from staging merge commit `aa2a948`. Local checks used Node.js 24.22.3, pnpm 11.25.0, Chromium, and synthetic disposable PostgreSQL 19.0 databases. The Docker-backed PostgreSQL 18.7 run is left to Foundation PR CI.

| Check | Result |
| --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Passed. |
| Migration and Prisma | Fresh fixture migrations and migration replay over the pre-upgrade fixture passed within the integration suite. Prisma Client generation passed. |
| `pnpm test:local` | Passed. The integration tests exercise block reconciliation, reciprocal unblock, report replay, event moderation permissions, and deletion with a retention hold. Browser tests exercise report submission, block and unblock, and organizer viewing. |
| Foundation PR and hosted staging | Pending the staging PR and reviewed rollout. |

For the hosted walkthrough, use a synthetic event and two separate guest sessions. Start an activity, submit a report, and block a crew peer. Verify that the affected activity closes with neutral wording. Unblock privately, then check that the report remains visible only to the organizer and explicitly assigned moderation staff. Check a reciprocal block separately. Use made-up names and report text.

## Organizer guest lookup

- AC-008-11 passed in the hosted integration fixture. The owner and assigned staff with revoke permission found the active check-in. A guest, another organization’s owner, and staff with moderation permission alone were denied. The test also checked CSRF, event isolation, literal name matching, and removal from results after revocation.
- `pnpm build`, `pnpm typecheck`, `pnpm lint`, and `pnpm test:local` passed. The local suite ran 23 unit and health tests, 35 integration tests, 9 browser tests, 1 provider proof, and 3 release tests. An earlier integration run used stale compiled server output and passed after rebuilding.
- Hosted browser walkthrough and Foundation CI are pending staging review and deployment. The local browser suite covers existing flows, and the new lookup is exercised by the hosted integration fixture.
