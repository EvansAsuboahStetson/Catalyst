# Specs 002 and 003 local verification

The local acceptance suite passed with Node 24.22.3, pnpm 11.25.0, PostgreSQL 18.7, and Chromium. Playwright ran the organizer and guest in separate browser contexts with a disposable database.

| Command | Result |
| --- | --- |
| `pnpm build`, `pnpm typecheck`, `pnpm lint` | Passed |
| `pnpm test:unit` | 11 Vitest and 2 Jest checks passed |
| `pnpm test:integration` | 12 reported PostgreSQL and API tests passed |
| `pnpm test:e2e` | 2 Foundation and 2 demo Playwright tests passed |
| `pnpm provider:proof`, `pnpm test:release` | 1 PostgreSQL provider proof and 3 release verifier tests passed |
| `pnpm test:local` | All suites passed in one run |

The guarded migration runner applied all migrations to fresh disposable databases and replayed them successfully. A separate upgrade applied Spec 003 after seeding Spec 002 and issuing an organizer session. The organization, owner membership, and session survived the upgrade. On the running Compose volume, the migrations and their replay succeeded and the demo seed completed.

## Identity and organization checks

| Check | Observed result |
| --- | --- |
| AC-002-01 | The demo organizer signed in, reloaded into Demo Organization, created a second organization, and signed out. The old cookie received 401. |
| AC-002-02 | The demo page and sign-in route returned 404 with the flag off. Config checks rejected non-loopback, hosted, and Render fixture startup. |
| AC-002-03 | Cross-origin requests and missing or incorrect CSRF were denied. Actor and role fields were rejected and no writes occurred. |
| AC-002-04 | The new organization and its owner membership committed together. A matching retry returned the same result. An injected failure at the audit insert rolled back both rows. |
| AC-002-05 | Organization owners and assigned staff had only their scoped permissions. Guest cookies conferred zero organizer access. Unknown and unauthorized event IDs returned the same response. |
| AC-002-06 | Revoking a staff assignment or membership blocked the next API call and the simulated event-room reconnect policy. The Foundation transport handshake still passed. |
| AC-002-07 | Pending and active guest credentials stayed in their event scope. Expired and revoked credentials were denied, including at the 24-hour cutoff. |
| AC-002-08 | Organizer sign-out left the guest confirmation accessible in the separate browser context. Revoking one guest left the other guest session valid. |

## Event and guest checks

| Check | Observed result |
| --- | --- |
| AC-003-01 | A draft saved, published, and opened for check-in. A guest checked in separately, reloaded to the same confirmation, and left availability closed. The organizer refreshed the count from zero to one. |
| AC-003-02 | Publication rejected invalid schedules, an unapproved meeting point, and an absent or incompatible activity. Unit tests rejected a daylight saving gap and required an offset for the repeated hour. |
| AC-003-03 | Lifecycle and schedule checks covered before open, pause, resume, scheduled end, actual end, cancellation, and stale revisions. |
| AC-003-04 | The QR decoded to the exact copied URL. Entry codes gated enrollment. Expired, revoked, and superseded invitations were denied, and existing check-ins survived rotation. |
| AC-003-05 | Preview created no attendance. Missing or stale consent, an incorrect code, and a guest cookie from another event were denied. Guests could read their own attendance. |
| AC-003-06 | Two joins competed for the final seat and exactly one committed. Concurrent pause and invitation rotation produced counts and access consistent with commit order. |
| AC-003-07 | Discarding the first success response and replaying the original pending cookie and key returned the same attendance and one seat. Changed input and revoked credentials failed. |
| AC-003-08 | Tenant swaps and ungranted staff operations were denied, including an attendance ID from another event. |
| AC-003-09 | Attendance revocation released one seat and denied the affected guest through both the status API and the simulated event-room policy. Post-event cutoff and invitation revocation were tested separately. |
| AC-003-10 | The guest flow passed keyboard and focus checks at 375 px. Clipboard denial selected the readable link. The sixth entry code attempt returned 429, and the preview route throttled requests without a guest cookie. The injected database failure log contained a request ID and omitted the guest name, code, and tokens. |

Verification uses the [unit tests](../../test/unit/event-time.test.ts), [PostgreSQL integration cases](../../test/integration/demo.test.ts), [browser walkthrough](../../test/e2e/demo.spec.ts), and [Foundation browser checks](../../test/e2e/foundation.spec.ts).

The demo is served from the existing Compose project at [Organizer](http://127.0.0.1:3000/organizer). The local setup and restart commands are in the [README](../../README.md).

## Review fixes · 2026-11-26

| Acceptance | Verification | Observed outcome |
| --- | --- | --- |
| FND-02, AC-03 | PostgreSQL integration suite | Both hosted modes rejected startup before managed sign-in. The local browser continued to serve the organizer and guest pages from an isolated checkout under `.codex`. |
| AC-003-02, AC-003-04 | PostgreSQL and Playwright suites | Publish errors used the template's duration and participant limits. With a skewed browser clock and a lost issuance response, the retry reused the key and returned the same invitation metadata. An explicit rotation produced the replacement link and QR. |
| AC-003-05, AC-003-06 | Disposable PostgreSQL fixtures | The worker function removed expired previews, skipped a locked event, and preserved unexpired previews and all sessions linked to attendance. Two joins competed for the final seat under each capacity limit and exactly one committed. |
| AC-003-10 | Local integration and unit tests | Direct requests used the socket address despite forwarded headers. Credential parsing rejected duplicate cookies and malformed values. |
| AC-05 | AMD64 Alpine base image scan | Trivy 0.70.0 reported zero high or critical findings with the pinned base and explicit APK dependencies. The complete release image scan follows the PR workflow. |

`pnpm install --frozen-lockfile`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test:local`, and `git diff --check` passed. The browser cases initially received 404s because the absolute HTML path included a hidden worktree directory. The relative file served from the explicit web root passed on rerun. The trusted ingress configuration and live proxy smoke test are part of hosted commissioning.

### Hosted check-in follow-up

`pnpm build`, `pnpm lint`, `pnpm typecheck`, and `pnpm test:local` passed on the combined hosted candidate. The integration run reported 21 passing results including subtests and replayed the migrations over a populated prior schema. For AC-HCI-04, synthetic requests through a configured loopback proxy used separate client budgets and retained the pending session's own limit. The AMD64 image preflight with the revised Dockerfile passed the Trivy high and critical gate. The exact release image and live ingress chain remain subject to the hosted deployment acceptance checks.

## Follow-up review fixes · 2026-11-26

| Acceptance | Verification | Observed outcome |
| --- | --- | --- |
| FND-02, AC-04 | Compiled worker and disposable PostgreSQL with a shortened test heartbeat | Temporarily hiding the cleanup function reproduced one error per tick. With the fix, heartbeats continued and two outages separated by successful cleanup produced one error each. |
| AC-003-04 | `pnpm test:e2e` | The lost-response replay told the organizer why the link was unavailable and named the rotation action. Rotation issued the replacement link and QR. |
| AC-003-05, AC-003-10 | `pnpm test:integration` | Cleanup removed expired previews and entry-code counters with no attempts left in the five-minute window, including an orphaned session counter. An in-window client limit still returned 429. Cleanup preserved sessions linked to attendance. |

`pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test:local`, and `git diff --check` passed with Node 24.22.3, pnpm 11.25.0, disposable PostgreSQL databases, and Chrome. The migration applied on a fresh fixture and replayed with fixture data intact. The GitHub PR check covers the complete image scan. Live proxy verification awaits hosted commissioning.

The combined hosted check-in branch passed the same commands, with 21 integration results including the populated-schema upgrade and client limits through a configured synthetic proxy.
