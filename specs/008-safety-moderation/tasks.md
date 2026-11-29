# Spec 008 tasks

| Task | Requirements | Verification |
| --- | --- | --- |
| Apply event safety migration and confirm replay | SAF-008-01–03 | `pnpm db:migrate` twice and `pnpm db:generate` |
| Add private block management and matching reconciliation | SAF-008-02–03 | AC-008-01–05, AC-008-08 |
| Add guest reporting and scoped organizer view | SAF-008-01 | AC-008-06–07 |
| Enforce report expiry and preserve documented holds | SAF-008-01 | AC-008-09 |
| Verify guest and organizer browser flows | SAF-008-01–03 | AC-008-10 and synthetic staging walkthrough |
