# Organizer activity setup API

The organizer event detail includes `activityZones` and `activities`. Zone times are ISO timestamps. Each activity includes its code, version, duration, group size, accessibility information, required resources, and event-level enabled and suspended flags.

Each mutation requires the existing organizer session, same-origin and CSRF checks, an idempotency key, and the event's expected revision. The response is the updated organizer event detail.

| Endpoint | Body in addition to expectedRevision | Required permission |
| --- | --- | --- |
| POST /v1/events/:id/activity-zones | Optional zoneId, name, directions, accessibility, capacity, approved, startsAt, endsAt, resources, optional accessibleRouteConfirmed | edit, draft event, open zone for edits |
| POST /v1/events/:id/activity-zones/:zoneId/confirm-route | None | edit, nonterminal event, approved open zone |
| POST /v1/events/:id/activity-zones/:zoneId/close | None | operate |
| POST /v1/events/:id/activities | code, version, action equal to enable, disable, suspend, or resume | edit for draft selection, operate for suspension and resumption of enabled activities on unfinished events |

Event publishing still requires an approved check-in meeting point. It also requires an enabled, unsuspended activity that fits the event and an approved open zone. The legacy meeting point can host a compatible activity across the event schedule. Joining remains subject to the original independent check-in cap.

While the Conversation starter is suspended, draft saves preserve its underlying selection and ignore the legacy `activityEnabled` input. Resume it through the activities endpoint before changing that selection. The event detail reports `activityEnabled: false` during suspension.
