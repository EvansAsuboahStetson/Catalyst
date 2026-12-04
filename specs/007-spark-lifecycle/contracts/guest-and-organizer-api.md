# Spec 007 API contract

Use the event-scoped URLs already used by Spec 006. Preserve the documented status and body of the existing response endpoint. Extend the `offer` object it returns and the same object in `GET /v1/events/:eventId/me`.

## Guest endpoints

| Method and path | Behavior |
| --- | --- |
| `GET /v1/events/:eventId/me` | Return the caller's current or recently terminal offer using the existing session scope. Include server time for deadline display. GET never records arrival or completion. |
| `POST /v1/events/:eventId/activity-offers/:offerId/arrive` | Record the authenticated guest’s own arrival. Start for both when quorum and eligibility hold. |
| `POST /v1/events/:eventId/activity-offers/:offerId/complete` | Record the authenticated guest’s own completion during an in-progress activity. Finish for both when quorum and eligibility hold. |
| `POST /v1/events/:eventId/activity-offers/:offerId/withdraw` | Withdraw from a confirmed or in-progress activity and reconcile the shared state. |

Guest mutations use the existing guest cookie, origin rules, CSRF, and `Idempotency-Key` headers. Body is `{ "expectedRevision": 3 }`. Respond with `200 { "offer": ... }` on accepted actions and exact idempotent replay. Use existing error envelopes and status conventions for invalid input, unavailable sessions, cross-event or cross-guest access, and stale revisions. Return a neutral conflict for actions that arrive too late or are outside the current phase. Persist a due transition under lock before returning a conflict if the endpoint reconciles it synchronously. Avoid throwing a conflict inside a transaction in a way that rolls back that transition. A successful replay never relies on a client timer.

### Offer additions

The view keeps existing `id`, `revision`, `state`, `deadline`, `accepted`, `activity`, `zone`, and `directions`. `deadline` still means **offer response deadline**.

| Field | Meaning |
| --- | --- |
| `state` | Add `IN_PROGRESS`, `COMPLETED`, and `ABANDONED`. Old rows can still return the Spec 006 states. |
| `arrivalDeadline` | ISO timestamp after confirmation. |
| `finishDeadline` | ISO timestamp once the activity starts. |
| `groupCode` | Shared code shown only to members of the confirmed offer. Scope any uniqueness guarantee to an event. |
| `arrived`, `done` | The caller's own recorded progress. |
| `prompt` | Curated prompt available after start. |

Use null or omit phase-specific additions outside their applicable state. Retain the terminal status for at least the existing recent-offer display window. Render the confirmed location and group code only in active phases. Keep the state and phase messages neutral. Response bodies contain no other guest ID, per-guest response, block reason, or moderation detail.

## Organizer cancellation

Use `POST /v1/events/:eventId/activity-offers/:offerId/cancel` with organizer session, CSRF, idempotency key, and `expectedRevision`. Reuse event operating permissions and audit conventions. Cancel only unfinished offers. Return `200 { "offer": { "id": "...", "state": "CANCELLED", "revision": 4 } }`. Use `ACTIVITY_UNAVAILABLE` for stale revisions and actions outside the current phase. Use the existing zone-close and event-end actions as independent invalidation paths. The first slice can test targeted cancellation through the organizer API, with organizer activity controls designed separately.

## Compatibility

Extend client types and renderers in the same release as the server. For pre-upgrade confirmed offers, keep the old display and cleanup behavior. Version any future socket signal so it can trigger a safe refetch without conveying guest data.
