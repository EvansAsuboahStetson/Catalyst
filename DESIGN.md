# Catalyst design brief

## Product

Catalyst helps people at an in-person event meet through short, voluntary activities. This design pass focuses on the Organizer workspace, where hosts set up events, manage check-in, handle safety reports, and review event results. Use synthetic content in mockups.

## Visual direction

Keep Catalyst's warm, grounded identity. Use a pale stone canvas, warm white surfaces, forest green for primary actions, dark charcoal text, and subtle borders. Use a readable sans serif with distinct page, section, and field-label styles. Use generous spacing in forms and compact rows for scanning event lists. Reserve red for errors and destructive actions. Pair status colors with text.

| Role | Color |
| --- | --- |
| Canvas | `#f4f5ee` |
| Surface | `#fffefa` |
| Primary | `#244c3a` |
| Text | `#242a24` |
| Secondary text | `#56635a` |
| Divider | `#d8ded4` |
| Selected surface | `#e5ede5` |

## Organizer workspace

- On desktop, anchor the event list and organization selector on the left. Put the selected event in the main workspace. On mobile, use a single column with a clear way back to the event list.
- Lead with the event name, schedule, lifecycle status, and next available action. Show check-in counts near the controls for opening, pausing, or ending check-in.
- Group the existing workflows into **Overview**, **Setup**, **Guest access**, **Safety**, and **Event summary**. Make the active section clear. In Setup, keep publish requirements near the Publish action. In Guest access, make link and QR actions easy to find and give revoke actions explicit labels.
- Show the Safety section and attendance revocation controls according to the organizer's existing permissions. Confirm the selected guest before revoking a check-in. Use clear, neutral copy in guest-facing states.
- In Event summary, show recorded join sessions, unique check-ins, and activity milestones in scan order. Give the feedback metrics different labels: **Would do it again** (Yes answers ÷ responses) and **Feedback participation** (responses ÷ eligible activity participations). Use counts such as **8 of 10** and **10 of 16**. Use an explicit empty state where the denominator is zero.

## Interaction and accessibility

Use labeled form controls, visible keyboard focus, readable contrast, and touch targets of at least 44 pixels. Design loading, empty, error, and success states. Make destructive confirmation dialogs clear about the action and its target. Keep private reconnection choices and individual feedback outside the organizer workspace.

## First-pass scope

The Organizer navigation presents existing workflows through Overview, Setup, Guest access, Safety, and Event summary. Setup and guest access carry forward AC-003-02 and AC-003-04. Safety carries forward AC-003-09, AC-008-07, and AC-008-11. Event summary carries forward AC-010-01–03. Each section uses the existing event permissions and server endpoints. The local browser walkthrough covers the organizer workflows with synthetic fixtures, and the responsive test exercises all five views at 1440 and 390 pixels.

Local verification passed with `pnpm build`, `pnpm typecheck`, `pnpm lint`, `git diff --check`, and eight tests from `pnpm exec playwright test --config .playwright.organizer-ui.config.ts`. The temporary config ran the standard demo suite on port 3038 with a separate disposable PostgreSQL fixture to preserve the local preview. Staging browser verification follows review and deployment.

## Guest Companion Hub

After check-in, the mobile layout groups the existing check-in confirmation, Social Window, crew, active offer, completed activities, and safety controls into cards. The bottom navigation moves focus without changing the URL fragment used by invitation links. Activities leads to the active offer when one exists and to completed activities otherwise.

This layout carries forward AC-003-05, AC-005-01–05, AC-007-01–07, AC-008-10, and AC-009-07. Browser verification uses the synthetic two-guest walkthrough, including navigation focus and no horizontal overflow at 375 pixels.

Local build, type checks, lint, and `git diff --check` passed. All eight demo Playwright tests passed with the standard configuration adapted to port 3038 and a disposable local database. Hosted browser verification follows staging deployment.

The mobile refinement puts the active offer immediately below the check-in header, collapses Social Window and crew controls during the activity, and keeps Accept, I’m here, or Mark done in the sticky action bar. This carries forward AC-005-01–05 and AC-007-01–07. Guest and organizer copy reflect the two-person Conversation starter matcher from AC-006-01. Organizer Safety uses the existing permission-scoped lookup for names and confirmation codes, then confirms the selected guest by name before revocation, covering AC-003-09, AC-HCI-05, and AC-008-11.

`pnpm typecheck`, `pnpm lint`, `pnpm build`, and `git diff --check` passed. The demo Playwright suite passed all eight tests on port 3038 with a disposable database and verified the sticky offer action at 375 pixels. `node --env-file=.env.example --import tsx --test test/integration/hosted-check-in.test.ts test/integration/demo.test.ts` passed all 29 tests, including exact confirmation-code lookup and event isolation. CI and hosted staging verification are pending review and deployment.

The Safety empty state covers both name and confirmation-code searches (SAF-008-04, AC-008-11). The mobile walkthrough verifies that Social Window and Crew start collapsed during an active offer and stay open after the guest expands them and the next poll returns (WIN-01, CREW-02, AC-005-01–04).

For this follow-up, `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `git diff --check` passed. All eight tests passed with `pnpm exec playwright test --config playwright.demo.config.ts` against a disposable local database. CI and the staging browser pass are pending deployment of the follow-up.

The guest hub copy and hierarchy follow-up makes the Social Window the first action before an offer, gives pause and close less visual weight, and states whether the crew is waiting for responses, arrivals, or completion. It uses the existing server states and sticky activity controls. This covers AC-005-01–04 and AC-007-01–03. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check`, and all nine local demo Playwright tests passed. Hosted verification is pending deployment.
