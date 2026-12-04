# Spec 009 implementation plan

1. Add disposable database tests for AC-009-01–06. Reuse event locks, guest cookie and CSRF checks, and the cutoff calculation. Use completed offer and invitation rows as eligibility evidence.
2. Add event-scoped storage for directional choices and per-activity feedback with unique constraints. Derive mutual visibility from both directions, current guest access, and blocks. Add cleanup and verify schema upgrades alongside fresh installs.
3. Implement the guest post-activity read and mutation paths. Test current-state responses on retry after a block or revocation so replay cannot reveal an obsolete mutual result.
4. Add the guest UI and cover AC-009-07 in Playwright. Run build, lint, type checks, and the full local suite. Open a feature PR targeting staging and record the hosted test results after rollout.
