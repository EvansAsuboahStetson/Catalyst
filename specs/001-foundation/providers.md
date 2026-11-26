# Foundation provider and budget proposal

**For founder approval · Published pricing rechecked 2026-11-26 · USD per month**

Start testing with **$0 in new provider spending**. The paid estimates below are for later approval when the hosted release needs production-like staging.

## Free testing phase

- **Local and CI.** Use the Compose stack and disposable data for migrations, organizer and guest flows, and browser checks. Use the current private GitHub repository and included Actions compute for PR checks. Check available usage before running additional hosted CI if the allowance is close to its limit. Paid private branch protection and its reviewer policy remain release acceptance items. [GitHub usage allowances](https://docs.github.com/en/billing/reference/product-usage-included) · [Private branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- **Temporary shared test URL for approval.** A Cloudflare Quick Tunnel can give a disposable Catalyst staging instance an HTTPS address at $0. The URL lasts for the tunnel session and changes on restart. Use a separate database and staging settings, run the guarded migration locally, and restrict the app to the agreed synthetic testers. Descope Free lists one OIDC app, MFA, and five test users with capped usage. Validate the confidential PKCE flow, exact redirect URLs, single client audience, fresh `auth_time` and signed MFA evidence with that provider before sharing the link. Get founder approval for the tunnel and identity setup first. [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) · [Descope Free](https://www.descope.com/pricing) · [Descope OIDC and MFA claims](https://docs.descope.com/security-best-practices/custom-claims)
- **Render Free alternative for review.** Free web services sleep when idle, the free database expires after 30 days, and the worker and managed pre-deploy hook require paid compute. Review a scoped operator-run migration and enforce $0 usage before choosing this option. [Render Free limits](https://render.com/docs/free) · [Render deploys](https://render.com/docs/deploys)
- **Upgrade for release verification.** After the feature tests pass and the founder approves spending, commission paid staging for the worker, managed migrations, recovery rehearsal, and rollout and isolation checks. Create production with its own database and identity tenant under the owner's exact release approval. Use synthetic data for staging and the initial owner-operated rehearsal.

## Proposed providers for the paid release

Propose a **$190 monthly spending limit before tax** for staging and production together. Plan on **$178.50 per month** until billing for the two identity tenants is confirmed. If one Auth0 Essentials subscription covers both tenants with the required MFA, the estimate is **$143.50 per month**. Both estimates reserve two GitHub seats and assume usage stays within included quotas.

- **Render Pro in Virginia.** Run one isolated staging environment and one isolated production environment in the same workspace. Keep Render deploy and configuration access with the owner. Testers use the staging app login. If another person needs Render deploy access for staging, confirm the cost and ownership of a separate production workspace before proceeding. Use managed PostgreSQL 18, private connections, and paid PITR. [Render plans](https://render.com/pricing) · [Regions](https://render.com/docs/regions) · [Environment controls](https://render.com/docs/projects) · [PostgreSQL support](https://render.com/docs/postgresql-upgrading)
- **GitHub branch protection and private GitHub Container Registry.** The two-seat Team estimate assumes an organization. The current repo is under a personal account, so verify whether GitHub Pro and an eligible collaborator meet the required reviews and checks there. Bring any ownership transfer back for approval. Scope registry publication to trusted staging builds and give Render pull access. Keep production approval and deploy access with the owner. GitHub currently lists Container registry image storage and transfers as free. [GitHub pricing](https://github.com/pricing) · [Branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [Registry billing](https://docs.github.com/en/billing/concepts/product-billing/github-packages#free-use-of-github-packages)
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
| GitHub plan allowance | Two Team seats at $4 each, pending the personal-repo check | 8.00 |
| Private container registry | GitHub Container Registry | 0.00 |
| Auth0 B2C Essentials | Entry tier at up to 500 monthly active accounts | 35.00 |
| Sentry Developer | One seat within the free quota | 0.00 |
| **Estimate with one identity subscription** | **Before metered overage and tax** | **143.50** |
| Additional staging identity allowance | Reserve another Essentials subscription if needed | 35.00 |
| **Planning estimate with two identity subscriptions** | **Before metered overage and tax** | **178.50** |

The planning estimate leaves **$11.50** for small usage or restore charges. Review a forecast above $190 before purchasing or resizing. Initial assumptions are fewer than 500 authenticated accounts per month, up to 25 GB of Render outbound traffic, CI within the selected GitHub allowance, and one short-lived staging PITR rehearsal. Use the provider HTTPS hostname for the rehearsal. Domain purchases and tax are outside the estimate. Paid Render Postgres includes PITR. Validate restore performance and service sizes in staging. The proposed approval limit is a spending decision threshold. Set available vendor budgets and alerts and monitor estimates at $95, $152, and $190. [Render pricing](https://render.com/pricing) · [Render Postgres recovery](https://render.com/docs/postgresql-backups) · [GitHub usage allowances](https://docs.github.com/en/billing/reference/product-usage-included) · [Auth0 pricing](https://auth0.com/pricing)

Verify how the Render web service receives the pre-deploy migration credential before configuring the hook. Bring any runtime exposure back for approval with the exact database grants. The migration role is scoped to the app schema and has read access to the environment marker. Production application credentials and promotion stay under owner control.
