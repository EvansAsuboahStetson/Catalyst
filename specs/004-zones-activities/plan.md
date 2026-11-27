# Spec 004 implementation plan

Keep the current check-in meeting point as the admission record. Add event-scoped activity zones and versioned activity selections alongside the existing records. Derive legacy zone hours from the event and preserve the legacy activity's zero-resource requirement. Store resource tags as normalized identifiers and timestamps as UTC instants.

Use the event row as the first lock for edits, publish, closures, and suspensions. Reuse organizer and staff authorization, event revisions, and idempotency. Keep resources and activities out of guest check-in responses. Evaluate the same eligibility rules on publication and when returning organizer setup. Preserve the independent check-in capacity counter and its database constraints.
