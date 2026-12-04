-- Local Compose initialization. Hosted bindings and passwords are provisioned separately.
BEGIN;

CREATE ROLE catalyst_api LOGIN PASSWORD 'local_api';
CREATE ROLE catalyst_worker LOGIN PASSWORD 'local_worker';
CREATE ROLE catalyst_migrator LOGIN PASSWORD 'local_migrator';

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA foundation_control;
CREATE SCHEMA foundation_app AUTHORIZATION catalyst_migrator;
CREATE SCHEMA pgboss AUTHORIZATION catalyst_migrator;

CREATE TABLE foundation_control.environment_identity (
  singleton boolean PRIMARY KEY CHECK (singleton),
  environment text NOT NULL CHECK (environment IN ('local', 'staging', 'production')),
  binding_id uuid NOT NULL
);

INSERT INTO foundation_control.environment_identity (singleton, environment, binding_id)
VALUES (true, 'local', '05fb0b93-98ee-49b1-9a01-34ffacb0aef8');

GRANT USAGE ON SCHEMA foundation_control TO catalyst_api, catalyst_worker, catalyst_migrator;
GRANT SELECT ON foundation_control.environment_identity TO catalyst_api, catalyst_worker, catalyst_migrator;
GRANT USAGE ON SCHEMA foundation_app TO catalyst_api, catalyst_worker;

COMMIT;
