# Spec 003 implementation plan

**Approved · Implemented locally**

Confirm [Spec 002](../002-identity/spec.md) local authorization and this feature spec before implementation. Use the existing React, NestJS, PostgreSQL, Prisma migration runner, and test commands. The design assumes all testing takes place on the local machine.

## Event setup and UI

Add an event module for organizer CRUD in draft, scoped event detail and count, state transitions, and audit. Create the smallest meeting-point and curated activity schemas that can be extended in Spec 004. Store declared event hours as UTC instants and retain the IANA time zone for display. Use server time for check-in and a server-relative schedule for **Use demo values**. Validate publication in one transaction and return field-level problems for expected form errors.

Add organizer list, form, and event detail routes to the same-origin React app. Show the sign-in and event flow from the local app entry. Use meaningful form labels, visible focus and errors, and status feedback that works with keyboard navigation. Render and copy the guest URL locally. Use the canonical loopback origin in generated links. For guests, show the invitation preview, consent form, and read-only confirmation. Preserve an explicit refresh of organizer counts and reload from the server in the guest view. Realtime event updates are a later feature.

## Invitation and guest transaction

Generate an opaque high-entropy token server-side and store only its digest. Convey the token in the copied link's URL fragment so page requests and referrers carry only the event path. A same-origin preview request passes the token in JSON and validates it. When check-in is open it sets a pending guest cookie bound to the event and current invitation. Pending attempts expire after 15 minutes or at invite expiry, whichever is earlier. Clear the fragment after the app can restore the pending state or an existing active guest session. Return only join information in the public preview. Use keyed digests for entry codes and for any request fingerprint that includes one. Rate-limit code attempts by event and pending session and by event and client. Keep pre-session throttling in place when no guest cookie is present.

For activation, begin a transaction, lock the event row, and recheck the database clock, latest event state, current invitation, pending session, consent, and remaining capacity. Commit attendance, active session binding, and the seat count together. Use the same first lock for state changes, invitation rotation, and attendance revocation. Enforce the seat cap with a database-constrained counter maintained when attendance enters or leaves the checked-in state. The database handles the last seat even if two requests arrive together.

The pending cookie is issued before the join form is submitted. After activation its server identity and event scope let the same browser retry a lost response. An identical replay of a committed request returns the existing valid guest result and refreshes the cookie lifetime. Re-check revocation and session expiry before replay. An active guest uses their scoped session for reloads, even if the organizer later rotates the invitation. Organizer mutations use idempotency and expected revision checks. Reveal a new invitation token at issuance only. If that response is lost, an authorized organizer can rotate to a replacement.

## Migration, security, and verification

Add forward-only migrations under the existing database binding. Persist event assignments and event-scoped guest sessions after the event and attendance tables are available. Review grants for the app role, particularly the seat counter, credential records, and audit. Reuse Spec 002's same-origin and CSRF checks. Keep logs redacted and record only safe operation names, scoped internal IDs, counts, and error categories. Preserve the approved post-event access limit and carry raw participation cleanup into the retention work in Spec 009.

Run unit checks for lifecycle, time zones, and invitation rules. Use PostgreSQL integration tests for publication, transaction retries, final-seat contention, and authorization. Extend the existing Playwright setup so the two-context walkthrough runs beside Foundation coverage. Verify the migration on both a clean database and one with Spec 002 records. Run `pnpm test:local` and record command outputs before local acceptance.
