# Spec 008 implementation plan

1. Start the feature branch from the reviewed staging tip. Confirm the report access, retention, and block scope decisions in the [draft](spec.md).
2. Implement event-scoped block and unblock using the existing guest session, CSRF, idempotency, and event lock. Reuse matching reconciliation in the same transaction. Cover AC-008-01–05, including reciprocal blocks, cross-event denial, and cancellation of an unfinished activity.
3. Add report submission and a scoped organizer queue. Reuse event authorization and attendance revocation. Test report visibility and cross-tenant denial with disposable fixtures.
4. Wire guest safety actions and organizer moderation into the existing pages. Check guest access before and during activities, including private block management, then run the existing local and staging suites.

## Documenting retention holds

The schema owner uses an access-restricted moderation or legal case record to document the report ID, event ID, authority, reason, approver, date, and review or release date before placing a hold. Record the report ID and the maintenance outcome in that same case when setting or clearing the hold. Keep report text within authorized moderation access. The scheduled job prunes a previously held report once the hold is cleared and the retention deadline has passed. Use synthetic records and the existing staging schema-owner path to verify the procedure.
