# Spec 009 staging walkthrough

Use an event with two synthetic guests in separate browser sessions. Complete an activity together and open **Completed activities** on each guest page. Have A choose B and have B refresh. B should see no mutual result. Have B choose A and refresh A’s panel. Both guests should see the mutual result. Submit optional feedback from one guest and skip it on the other. Withdraw a choice and refresh the other panel to confirm the result clears.

Repeat with a mutual result, then place a block or have the organizer revoke one check-in. Refresh the remaining guest’s completed activities and verify that the result clears without naming an enforcement action. After unblocking, refresh both panels and verify that the result stays hidden until both guests make new choices. The revoked guest should lose access. Complete this walkthrough after applying migration `20261129020000_guest_reconnection` on staging. Use the existing Render migration bootstrap and remove its temporary credentials before the normal staging redeploy.

The server stores one choice per direction for an event peer pair and one feedback response per completed activity participant. Writes return a neutral acknowledgement. The guest panel rereads current state before displaying a saved result. A refresh picks up changes made by the other guest. The migration schedules cleanup through the existing startup and hourly maintenance path. The schema owner can place a documented feedback retention hold.

## Local results

- `pnpm build`, `pnpm typecheck`, `pnpm lint`, `git diff --check`, and `pnpm test:local` passed. The local suite ran 23 unit and health tests, 35 integration tests, 9 browser tests, 1 provider proof, and 3 release tests.
- The integration and browser runs exercised AC-009-01–07 through the matching lifecycle fixture. They checked historical eligibility, one-sided privacy, both choices, withdrawal, repeat and concurrent writes, optional feedback, block and revocation, peer expiry, held feedback cleanup, and persistence after activity-card expiry. The integration fixture was rerun with the final history assertions and passed.
- Foundation CI and the hosted walkthrough are pending. The local browser checks used Chromium. Hosted Safari and Chrome remain part of the staging walkthrough.

- The fresh-consent regression failed on the original implementation and passed after the fix. The focused integration run verified immediate clearing of both choices, discard of choices submitted during the block, safe retries, and restoration only after two new opt-ins. Build, type checks, lint, and the full local suite passed.
