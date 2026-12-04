# Catalyst product and engineering invariants

- Participation is voluntary. Physical presence and an open Social Window are distinct. Crew members consent individually and may withdraw.
- Enforce tenant scope, privacy, safety, availability, and capacity on the server. Use transactional state, stable concurrency controls, and idempotency where work can be retried.
- Mutual reconnection requires consent. Restrict moderation data and protect private selections.
- Use only staging and production as persistent hosted environments. Keep databases, secrets, auth, and deployment authority isolated. Use synthetic data in staging.
- Record tested release evidence for an immutable digest. Apply forward-compatible migrations and keep a usable rollback. Production promotion belongs to the owner.
