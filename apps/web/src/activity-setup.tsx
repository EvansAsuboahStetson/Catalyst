import { useState, type FormEvent } from 'react';
import { displayDate, type ActivityZone, type EventDetails } from './demo-api.js';
import { eventTime, timeZoneOffset, utcInstant } from './event-time.js';

function ZoneForm({ event, zone, busy, onSave, onCancel }: {
  event: EventDetails;
  zone?: ActivityZone;
  busy: boolean;
  onSave: (values: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState('');
  const start = zone?.startsAt ?? event.startsAt;
  const end = zone?.endsAt ?? event.endsAt;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    try {
      onSave({
        ...(zone ? { zoneId: zone.id } : {}),
        name: value('name'), directions: value('directions'), accessibility: value('accessibility'),
        capacity: Number(value('capacity')), approved: form.has('approved'),
        accessibleRouteConfirmed: form.has('accessibleRouteConfirmed'),
        startsAt: utcInstant(value('startsAt'), event.timeZone, value('startOffset')),
        endsAt: utcInstant(value('endsAt'), event.timeZone, value('endOffset')),
        resources: value('resources').split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean),
      });
      setError('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Check the zone settings.');
    }
  }
  return <form onSubmit={submit}>
    <label>Zone name<input name="name" defaultValue={zone?.name} maxLength={120} required /></label>
    <label>Public directions<textarea name="directions" defaultValue={zone?.directions} maxLength={300} required /></label>
    <label>Accessibility information<textarea name="accessibility" defaultValue={zone?.accessibility} maxLength={300} required /></label>
    <label>Zone capacity<input name="capacity" type="number" min="1" max="200" defaultValue={zone?.capacity ?? event.capacity} required /></label>
    <label>Opens in {event.timeZone}<input name="startsAt" type="datetime-local" step="0.001" defaultValue={eventTime(start, event.timeZone)} required /></label>
    <label>Closes in {event.timeZone}<input name="endsAt" type="datetime-local" step="0.001" defaultValue={eventTime(end, event.timeZone)} required /></label>
    <details><summary>UTC offsets for repeated times</summary>
      <label>Opening offset<input name="startOffset" placeholder="-04:00" defaultValue={timeZoneOffset(start, event.timeZone)} /></label>
      <label>Closing offset<input name="endOffset" placeholder="-05:00" defaultValue={timeZoneOffset(end, event.timeZone)} /></label>
    </details>
    <label>Resource tags, separated by commas<input name="resources" defaultValue={zone?.resources.join(', ')} placeholder="table, chairs" /></label>
    <label className="check"><input name="approved" type="checkbox" defaultChecked={zone?.approved} />Approve this public activity zone</label>
    <label className="check"><input name="accessibleRouteConfirmed" type="checkbox" defaultChecked={zone?.accessibleRouteConfirmed} />Confirm guests can reach this zone from check-in via an accessible route within three minutes</label>
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      <button disabled={busy}>Save zone</button>
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Close zone form</button>
    </div>
  </form>;
}

export function ActivitySetup({ event, busy, onChange }: {
  event: EventDetails;
  busy: boolean;
  onChange: (path: string, values?: Record<string, unknown>, onSaved?: () => void) => void;
}) {
  const [editing, setEditing] = useState<string>();
  const canEdit = event.permissions.includes('edit') && event.state !== 'ENDED' && event.state !== 'CANCELLED';
  const canOperate = event.permissions.includes('operate') && event.state !== 'ENDED' && event.state !== 'CANCELLED';
  const zones = event.activityZones ?? [];
  const selected = zones.find((zone) => zone.id === editing);
  return <section className="subsection" aria-labelledby="activity-zones-title">
    <h3 id="activity-zones-title">Activity zones</h3>
    {zones.map((zone) => <div key={zone.id}>
      <p><strong>{zone.name}</strong> · {zone.closed ? 'Closed' : zone.approved ? 'Approved' : 'Awaiting approval'} · capacity {zone.capacity}</p>
      <p>{zone.directions} · {zone.accessibility}</p>
      <p>{displayDate(zone.startsAt, event.timeZone)} – {displayDate(zone.endsAt, event.timeZone)}
        {zone.resources.length > 0 && <> · {zone.resources.join(', ')}</>}</p>
      {zone.approved && !zone.closed && <p>{zone.accessibleRouteConfirmed
        ? 'Accessible route confirmed'
        : 'Confirm only if guests can reach this zone from check-in via an accessible route within three minutes.'}</p>}
      <div className="actions">
        {canEdit && event.state === 'DRAFT' && !zone.closed &&
          <button className="secondary" disabled={busy} onClick={() => setEditing(zone.id)}>Edit {zone.name}</button>}
        {canEdit && event.state !== 'DRAFT' && zone.approved && !zone.closed && !zone.accessibleRouteConfirmed &&
          <button className="secondary" disabled={busy}
            onClick={() => onChange('/activity-zones/' + zone.id + '/confirm-route')}>Confirm accessible route to {zone.name}</button>}
        {canOperate && !zone.closed && <button className="secondary" disabled={busy}
          onClick={() => onChange('/activity-zones/' + zone.id + '/close')}>Close {zone.name}</button>}
      </div>
    </div>)}
    {canEdit && event.state === 'DRAFT' && <button className="secondary" disabled={busy}
      onClick={() => setEditing('new')}>Add activity zone</button>}
    {editing && canEdit && event.state === 'DRAFT' && <ZoneForm key={editing} event={event} zone={selected} busy={busy}
      onSave={(values) => onChange('/activity-zones', values, () => setEditing(undefined))} onCancel={() => setEditing(undefined)} />}
    <h3>Activity library</h3>
    {(event.activities ?? []).map((activity) => <div key={activity.code + ':' + activity.version}>
      <p><strong>{activity.name}</strong> · {activity.durationMinutes} min · {activity.groupMin}–{activity.groupMax} participants
        {' · '}{activity.suspended ? 'Suspended' : activity.enabled ? 'Enabled' : 'Disabled'}</p>
      <p>{activity.accessibility}{activity.requiredResources.length > 0 && <> · Requires {activity.requiredResources.join(', ')}</>}</p>
      <div className="actions">
        {canEdit && event.state === 'DRAFT' && !activity.suspended && <button className="secondary" disabled={busy} onClick={() => onChange('/activities', {
          code: activity.code, version: activity.version, action: activity.enabled ? 'disable' : 'enable',
        })}>{activity.enabled ? 'Disable' : 'Enable'} {activity.name}</button>}
        {canOperate && activity.enabled && <button className="secondary" disabled={busy}
          onClick={() => onChange('/activities', {
            code: activity.code, version: activity.version, action: activity.suspended ? 'resume' : 'suspend',
          })}>{activity.suspended ? 'Resume' : 'Suspend'} {activity.name}</button>}
      </div>
    </div>)}
  </section>;
}
