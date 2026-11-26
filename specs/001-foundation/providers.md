# Foundation provider and budget proposal

**For founder approval · 2026-11-25 · USD per month**

Approve a baseline of **$143.50 per month** and an initial **$190 monthly spending limit before tax**. The baseline assumes two GitHub seats, one Auth0 Essentials subscription covering both tenants, and use within the included quotas. The spending limit allows for a separately billed staging identity subscription and initial usage or restore costs.

## Proposed providers

- **Render Pro in Virginia.** Run one isolated staging environment and one isolated production environment in the same workspace. Keep Render deploy and configuration access with the owner. Testers use the staging app login. If another person needs Render deploy access for staging, confirm the cost and ownership of a separate production workspace before proceeding. Use managed PostgreSQL 18, private connections, and paid PITR. [Render plans](https://render.com/pricing) · [Regions](https://render.com/docs/regions) · [Environment controls](https://render.com/docs/projects) · [PostgreSQL support](https://render.com/docs/postgresql-upgrading)
- **GitHub Team and private GitHub Container Registry.** Budget two seats to support an eligible reviewer and require reviews and checks on the private branches. Scope registry publication to trusted staging builds and give Render pull access. Keep production approval and deploy access with the owner. GitHub currently lists container image storage and transfers as free. [GitHub pricing](https://github.com/pricing) · [Branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [Registry billing](https://docs.github.com/en/billing/concepts/product-billing/github-packages)
- **Auth0 B2C Essentials.** Start with separate US staging and production tenants and client IDs. Use Universal Login and enforce MFA for privileged users and staging testers. Link a verified issuer and subject to an explicitly confirmed guest upgrade in Spec 002. Auth0 supports profile export through its Management API. Confirm both tenants' MFA entitlements, separation, guest upgrade proof, and billing at account setup. The local token fixture verifies the app boundary. [Auth0 pricing](https://auth0.com/pricing) · [MFA policies](https://developer.auth0.com/resources/labs/actions/secure-user-accounts-with-auth0-actions-and-custom-mfa) · [Auth0 exports](https://support.auth0.com/center/s/article/Backup-Auth0-Data)
- **Sentry Developer and Render monitoring.** Start with one monitoring seat and separate staging and production Sentry projects. Use Render metrics for service and database health. Keep error data redacted and verify alert routing and free quota in the hosted rehearsal. [Sentry pricing](https://sentry.io/pricing/) · [Render plan features](https://render.com/docs/platform-features-by-plan)
- **pg-boss on PostgreSQL** is the queue candidate for Spec 006. It adds no separate hosted queue bill. Adopt it after the compatibility proof and the founder's provider decision. [pg-boss Prisma adapter](https://github.com/timgit/pg-boss/blob/master/docs/api/adapters.md)

## Monthly estimate

| Line item | Sizing and assumption | USD |
| --- | --- | ---: |
| Render Pro workspace | One workspace with private environment isolation | 25.00 |
| Staging compute | Web and worker at 0.5 CPU and 512 MB each, PostgreSQL at 256 MB | 20.00 |
| Production compute | Web at 1 CPU and 2 GB, worker at 0.5 CPU and 512 MB, PostgreSQL at 1 GB | 51.00 |
| PostgreSQL storage allowance | 5 GB staging and 10 GB production at $0.30 per GB, budgeting the full 15 GB | 4.50 |
| GitHub Team | Two seats at $4 each | 8.00 |
| Private container registry | GitHub Container Registry | 0.00 |
| Auth0 B2C Essentials | Entry tier at up to 500 monthly active accounts | 35.00 |
| Sentry Developer | One seat within the free quota | 0.00 |
| **Baseline** | **Before metered overage and tax** | **143.50** |

If Auth0 bills a second $35 subscription for staging, the baseline becomes **$178.50**. The remaining **$11.50** under the proposed limit covers small usage charges. Review any forecast above $190 before purchasing or resizing. Initial assumptions are fewer than 500 authenticated accounts per month, up to 25 GB of Render outbound traffic, CI within the Team allowance, and one short-lived staging PITR rehearsal. Paid Render Postgres includes PITR. Its restore performance and the compute sizing need validation in staging. Budget alerts at 50%, 80%, and 100% correspond to $95, $152, and $190. [Render pricing](https://render.com/pricing?trk=public_profile__reactions-text) · [Render plan limits](https://render.com/docs/new-workspace-plans) · [Render Postgres recovery](https://render.com/docs/postgresql-backups) · [GitHub usage allowances](https://docs.github.com/en/billing/reference/product-usage-included) · [Auth0 pricing](https://auth0.com/pricing)

Verify how the Render web service receives the pre-deploy migration credential before configuring the hook. Bring any runtime exposure back for approval with the exact database grants. The migration role is scoped to the app schema and has read access to the environment marker. Production application credentials and promotion stay under owner control.
