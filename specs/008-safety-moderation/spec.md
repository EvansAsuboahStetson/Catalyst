# Spec 008 — Safety and moderation

**Status** — Scope approved by the founder on 2026-11-29.

This slice covers guest reporting, blocking and unblocking, and authorized organizer moderation. It builds on [SAF-01 in the Catalyst architecture](../../docs/architecture/catalyst-design.md) and the [Spec 007 activity lifecycle](../007-spark-lifecycle/spec.md).

## Requirements

- **SAF-008-01** — Let guests report a concern without waiting for an activity to finish. Restrict access to reports and moderation actions to authorized staff.
- **SAF-008-02** — Let a guest block another guest. Prevent matching while either guest has an active block against the other. Close unfinished activities they share and show a neutral status to affected guests.
- **SAF-008-03** — Let the guest who placed a block remove it. Keep that action private. The pair can be considered for a fresh offer only if neither guest still blocks the other and all matching rules pass. A fresh offer requires independent acceptance from both guests. Previously closed activities stay closed, and existing reports and organizer restrictions remain in effect.

- **SAF-008-04** — Let event owners and staff assigned attendance revocation search the selected event’s active check-ins by display name. Show names and check-in times, and confirm revocation of the selected attendance through the existing audited action.

## Unblock acceptance

| ID | Check |
| --- | --- |
| AC-008-01 | With a block in one direction, its owner can remove it. The other guest receives no unblock notification. |
| AC-008-02 | With blocks in both directions, removing one still prevents matching. |
| AC-008-03 | An unrelated guest cannot remove a block. Repeating a successful unblock leaves the same result. |
| AC-008-04 | After both sides are clear, existing matching and safety rules still apply. Any replacement uses a fresh offer and independent acceptance. |
| AC-008-05 | Unblocking preserves previously closed activities, submitted reports, and organizer restrictions. |

## Approved scope decisions

- Scope guest blocks to the current event and to guests who shared a crew or activity. Let the guest manage their own blocks while their event session is valid. Apply changes immediately through the existing event transaction.
- Support event-level reports and reports about a guest from a shared crew or activity. Collect a category and optional short description. Limit report access to the organizer who owns the event and staff explicitly granted moderation access. Reuse the existing attendance revocation action for removals.
- Apply the architecture's 30-day raw participation retention rule to the pilot reports, subject to documented safety or legal holds. Do not add a new retention exception in this slice.
