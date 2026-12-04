# Catalyst development instructions

Read [CONSTITUTION.md](CONSTITUTION.md), the [approved design](docs/architecture/catalyst-design.md), and the applicable approved spec and acceptance checks before implementation.

- Map changes to requirement and acceptance IDs. Use the feature branch and reviewed PR path into `staging`. Keep `main` as the approved production release record.
- Use the documented local and CI checks. Record commands, observed outcomes, and skipped or pending checks with their reasons.
- Obtain founder approval for consequential changes to scope, auth, security, retention, providers, and cost. The provider and budget approval covers provisioning. The owner separately approves and performs production releases of the exact staged manifest.
- Use disposable local fixtures and synthetic staging data. Keep production deploy access, credentials, and data outside agent and CI workflows.
