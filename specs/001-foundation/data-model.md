# Foundation data model

Companion to [Spec 001](spec.md). The minimum durable runtime state is a database identity marker and worker heartbeat records. Times use UTC and PostgreSQL timestamps with time zone.

## Database identity

| Proposed field | Constraint or purpose |
| --- | --- |
| Singleton key | A primary key and check constraint enforce one marker per database. |
| Environment | Required value from `local`, `staging`, or `production`. CI uses the local mode with its own disposable database. |
| Binding ID | Required UUID generated during database commissioning. Startup and migration compare it with independently configured expected values. |

Initialize the marker using the provisioning role before granting runtime and migration access. Those roles can read the marker. The provisioning role owns changes to it. An absent or mismatched marker fails the connection preflight before application writes or DDL. A restore copies the original marker. The operator verifies the restored Render database, assigns a fresh binding, and updates the expected binding and connection settings for both services during cutover.

## Worker heartbeat

| Proposed field | Constraint or purpose |
| --- | --- |
| Instance ID | Process-specific UUID primary key. Old and new instances can overlap during a rollout. |
| Source commit | Build metadata embedded in the image, used with the platform's resolved image digest. |
| Started at | Database time at the first successful registration of the instance. |
| Observed at | Database time refreshed by a periodic upsert. Indexed for freshness checks and cleanup. |

Grant the worker access to write its heartbeat. Use the proposed 15-second cadence and 60-second stale threshold until the staging rehearsal validates them. The operator checks for a fresh heartbeat from the new process with the expected source commit after deploy. Retain recent records only, with routine pruning documented in the implementation. Heartbeat data contains operational identifiers and timestamps only.

## Migration and test data

Prisma owns forward migrations for application tables. The release preflight checks the marker before applying them. Document the migration role, initial grants, and compatibility with a previously running image.

The queue and restore rehearsals use a synthetic activity record, a durable outbox entry, and a uniquely keyed handler effect. Use test-only schemas on disposable PostgreSQL or during approved staging rehearsals. The fixture records committed and rolled-back transactions, and timestamped writes for measuring the restore point. Production domain tables and matching-job state belong to later feature specs.
