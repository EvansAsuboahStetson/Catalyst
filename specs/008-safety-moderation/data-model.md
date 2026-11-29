# Spec 008 data and permissions

The migration grants the API role insert and delete access to the existing directional matching block table. Block ownership comes from the authenticated attendance session. Changes use the same event lock as crew and activity mutations.

`safety_crew_peer` records one canonical pair per event. The migration snapshots current crews. A trigger remembers future crew joins. Older departed crew members can be identified through matching invitations when available.

`safety_report` uses event-scoped foreign keys for both the reporter and the optional subject. Report text and identities are restricted to event moderation. The report response to the guest contains a receipt ID. The report body is excluded from the mutation replay record.

Owners receive moderation access through the existing event authorization rules. Staff require the explicit `moderate` event assignment. Attendance revocation retains its existing independent authorization and audit behavior.

The API role can invoke a restricted pruning function. The database clock and effective event end determine eligibility for deletion. A schema owner can preserve a report by recording a documented safety or legal hold. API sessions cannot set that hold.
