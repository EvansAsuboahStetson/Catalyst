# Hosted check-in tasks

**Approved for local implementation and GitHub checks · 2026-11-26**

| Task | Depends on | Requirements and checks | Deliverable and verification |
| --- | --- | --- | --- |
| T01 Review scope and provider fit | Passing local slice, founder review | HCI-01, HCI-07–08, AC-HCI-01 and AC-HCI-08 | Confirm private-repo rules, eligible reviewer, identity tenant and MFA coverage, scoped migration secrets, and service sizing. Record scope and budget approval before provisioning. |
| T02 Staging tester authorization | T01 identity design approval | HCI-01 and HCI-03, AC-HCI-01 and AC-HCI-03 | Implement the bound OIDC transaction, tester session, allowlist, no-index controls, and HTTP and socket gate. Test with disposable identities and verify the managed staging tester after provisioning. |
| T03 Verified organizer and hosted check-in | T02 | HCI-02 and HCI-04, AC-HCI-02 and AC-HCI-04 | Reuse identity, event, and guest logic with verified organizers and the hosted origin. Verify phone check-in, authorization, consent, throttling, and concurrency. |
| T04 Owner controls and data readiness | T03 | HCI-05–06, AC-HCI-05–06 | Exercise revocation and guest cutoff in staging. Review consent and support. Rehearse approved cleanup, including a synthetic restore, before the first real event. |
| T05 Staged release evidence | T01–04 and provider budget approval | HCI-07, AC-HCI-07 | Run PR checks and review. Build and verify the staging image and record migration, phone smoke, matching web and worker digests, alerts, rollback, and restore. |
| T06 Owner commissioning | T05 and exact owner manifest approval | HCI-05–07, AC-HCI-05–07 | The owner promotes the approved digest and operates the synthetic rehearsal. Record results in the approved release record. Admit real guests after the consent, support, and retention checks pass. |
