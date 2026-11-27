# Spec 004 data model

`activity_zone` stores event-scoped public-zone settings, approval and closure, UTC operating bounds, and resource tags. Index by event. The existing `zone` row remains the check-in meeting point.

`activity_template.required_resources` stores an array of resource tags. The existing Conversation starter requires none. Table trivia requires a table. New selections use `event_activity_selection` with the event and template version as its primary key. The Conversation starter keeps its original `event_activity` row and key so the prior application still operates after the migration. Both selection tables carry a suspension flag. No rows are deleted or rewritten by the migration.

Use event locking and current permissions for mutation. Organizer audit entries record action names and event IDs. The migration adds tables and defaults in place, so application rollback can retain the schema and its new records. The prior revision shows and edits its single meeting point and Conversation starter.

The prior application reads only the stored enabled flag and therefore treats a suspended Conversation starter as enabled.
