import type { Pool } from 'pg';
import { transaction } from '../../../../packages/database/src/transaction.js';
import { checkInOpen, type EventRow } from './events.js';
import { databaseNow, notFound } from './http.js';
import { eventPermissions } from './identity.js';
import { loadMatchingTemplates, loadMatchingZones, matchingCrews } from './matching-eligibility.js';
import { findZoneWithCapacity } from './matching-offers.js';
import { matchingInterval } from './matching-timing.js';

export function matchingDiagnostics(database: Pool, userId: string, eventId: string) {
  return transaction(database, async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    if (!(await eventPermissions(client, userId, eventId)).includes('read')) notFound();
    const { rows: [event] } = await client.query<Pick<EventRow, 'state' | 'starts_at' | 'ends_at'>>(
      'SELECT state, starts_at, ends_at FROM foundation_app.event WHERE id = $1', [eventId],
    );
    if (!event) notFound();
    const now = await databaseNow(client);
    const counts = { ready: 0, shortWindow: 0, noArea: 0, noCapacity: 0 };
    if (!checkInOpen(event, now)) return { state: 'inactive', ...counts };

    const templates = await loadMatchingTemplates(client, eventId);
    if (!templates.length) return { state: 'noActivities', ...counts };

    const crews = await matchingCrews(client, eventId, now, now);
    const fits = [];
    for (const template of templates) {
      const interval = matchingInterval(now, template.durationMinutes, []);
      if (!interval) continue;
      const zones = await loadMatchingZones(client, eventId, now, interval.endsAt, template);
      const hasCapacity = Boolean(await findZoneWithCapacity(client, eventId, interval, zones));
      fits.push({ endsAt: interval.endsAt, hasArea: zones.length > 0, hasCapacity });
    }

    for (const crew of crews) {
      const timeFits = fits.filter(({ endsAt }) => endsAt <= crew.availableUntil && endsAt <= event.ends_at);
      if (!timeFits.length) counts.shortWindow++;
      else if (timeFits.some(({ hasCapacity }) => hasCapacity)) counts.ready++;
      else if (timeFits.some(({ hasArea }) => hasArea)) counts.noCapacity++;
      else counts.noArea++;
    }
    return { state: 'live', ...counts };
  });
}
