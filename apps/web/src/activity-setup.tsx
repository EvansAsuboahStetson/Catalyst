import { useState, type FormEvent } from 'react';
import { fitsActivity } from '../../../packages/contracts/src/activity-eligibility.js';
import { supportsAutomaticMatching } from '../../../packages/contracts/src/matching-activities.js';
import { displayDate, minimumGroupSize, type ActivityZone, type EventDetails } from './demo-api.js';
import { ErrorNotice } from './demo-layout.js';
import { eventTime, repeatedLocalTime, timeZoneOffset, utcInstant } from './event-time.js';

const resources = new Map([
  ['table', 'Tables'], ['chairs', 'Chairs'], ['power-outlets', 'Power outlets'], ['quiet-space', 'Quiet space'],
]);

function resourceLabel(tag: string) {
  const words = tag.replaceAll('-', ' ');
  return resources.get(tag) ?? words.charAt(0).toUpperCase() + words.slice(1);
}

const travelLabels = {
  unknown: 'Not sure', 'same-space': 'Same space', 'one-minute': 'About 1 minute',
  'three-minutes': 'About 3 minutes', longer: 'Longer than 3 minutes',
};
const stepFreeLabels = { unknown: 'Step-free access unknown', yes: 'Step-free route', no: 'Route has steps' };

function ZoneForm({ event, zone, busy, serverError, onSave, onCancel }: {
  event: EventDetails;
  zone?: ActivityZone;
  busy: boolean;
  serverError: string;
  onSave: (values: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState('');
  const [resourceError, setResourceError] = useState('');
  const start = zone?.startsAt ?? event.startsAt;
  const end = zone?.endsAt ?? event.endsAt;
  const [wholeEvent, setWholeEvent] = useState(zone?.wholeEvent ?? (start === event.startsAt && end === event.endsAt));
  const [travelTime, setTravelTime] = useState(zone?.travelTime ?? 'unknown');
  const [stepFree, setStepFree] = useState(zone?.stepFree ?? 'unknown');
  const [routeChanged, setRouteChanged] = useState(false);
  const keepPriorConfirmation = !!zone?.accessibleRouteConfirmed && !routeChanged;
  const confirmed = keepPriorConfirmation || (stepFree === 'yes' && ['same-space', 'one-minute', 'three-minutes'].includes(travelTime));
  const [formValues, setFormValues] = useState<FormData>();
  const [showOther, setShowOther] = useState(false);
  const activityOptions = event.activities ?? [];
  const options = [...new Set([
    ...resources.keys(), ...activityOptions.flatMap((activity) => activity.requiredResources), ...(zone?.resources ?? []),
  ])];
  const startWall = eventTime(start, event.timeZone).slice(0, 16);
  const endWall = eventTime(end, event.timeZone).slice(0, 16);
  const startOffset = timeZoneOffset(start, event.timeZone);
  const endOffset = timeZoneOffset(end, event.timeZone);

  function areaValues(form?: FormData) {
    const value = (name: string, fallback = '') => String(form?.get(name) ?? fallback).trim();
    const capacity = Number(value('capacity', String(zone?.capacity ?? event.capacity)));
    const tags = form ? form.getAll('resources').map(String) : zone?.resources ?? [];
    const custom = value('otherResources').toLowerCase().split(',').map((tag) => tag.trim().replace(/\s+/g, '-')).filter(Boolean);
    function instant(name: string, offsetName: string, wall: string, offset: string, original: string) {
      const entered = value(name, wall);
      const enteredOffset = value(offsetName, entered === wall ? offset : '');
      return entered === wall && enteredOffset === offset ? original : utcInstant(entered, event.timeZone, repeatedLocalTime(entered, event.timeZone) ? enteredOffset : '');
    }
    return {
      name: value('name'), directions: value('directions'), accessibility: value('accessibility'),
      capacity, wholeEvent, approved: true,
      ...((!keepPriorConfirmation || zone?.travelTime) ? { travelTime, stepFree } : {}),
      startsAt: wholeEvent ? event.startsAt : instant('startsAt', 'startOffset', startWall, startOffset, start),
      endsAt: wholeEvent ? event.endsAt : instant('endsAt', 'endOffset', endWall, endOffset, end),
      resources: [...new Set([...tags, ...custom])],
    };
  }

  function validHours(startsAt: string, endsAt: string) {
    return startsAt >= event.startsAt && endsAt <= event.endsAt && startsAt < endsAt;
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const values = areaValues(new FormData(e.currentTarget));
      if (values.resources.length > 20 || values.resources.some((tag) => tag.length > 32 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tag))) {
        setShowOther(true);
        setResourceError('Use up to 20 resources, with up to 32 letters (A–Z), numbers, spaces, or hyphens per name.');
        return;
      }
      if (!validHours(values.startsAt, values.endsAt)) {
        throw new Error('Area hours must fall within the event schedule.');
      }
      onSave({ ...(zone ? { zoneId: zone.id } : {}), ...values });
      setError('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Check the area settings.');
    }
  }

  function preview() {
    try {
      const values = areaValues(formValues);
      if (!validHours(values.startsAt, values.endsAt)) return null;
      return { ...values, closed: false, startsAt: new Date(values.startsAt), endsAt: new Date(values.endsAt) };
    } catch {
      return null;
    }
  }

  const openingWall = String(formValues?.get('startsAt') ?? startWall);
  const closingWall = String(formValues?.get('endsAt') ?? endWall);
  const area = preview();
  const schedule = { capacity: event.capacity, startsAt: new Date(event.startsAt), endsAt: new Date(event.endsAt) };
  const areaCapacity = Number(formValues?.get('capacity') ?? zone?.capacity ?? event.capacity);
  const minimum = minimumGroupSize(activityOptions);
  const areaTooSmall = minimum !== null && areaCapacity > 0 && areaCapacity < minimum;
  const eventTooSmall = minimum !== null && event.capacity < minimum;
  const enabled = activityOptions.filter((activity) => activity.enabled && !activity.suspended);
  return <form onSubmit={submit} onChange={(e) => setFormValues(new FormData(e.currentTarget))}>
    <label>Area name<input name="name" defaultValue={zone?.name} maxLength={120} required /></label>
    <label>Directions guests will see<textarea name="directions" defaultValue={zone?.directions} maxLength={300} required /></label>
    <label>Accessibility information<textarea name="accessibility" defaultValue={zone?.accessibility} maxLength={300} required /></label>
    <label>Spaces<input name="capacity" type="number" min="1" max="200" defaultValue={zone?.capacity ?? event.capacity}
      aria-describedby={areaTooSmall ? 'area-capacity-warning' : undefined} required />
      {areaTooSmall && <span className="muted" id="area-capacity-warning">Activities need at least {minimum} people.</span>}
    </label>
    <label className="check"><input type="checkbox" checked={wholeEvent} onChange={(e) => setWholeEvent(e.target.checked)} />Open for the whole event</label>
    <fieldset className="area-fields" hidden={wholeEvent}>
      <legend>Area hours</legend>
      <div className="field-grid">
        <label>Opens in {event.timeZone}<input name="startsAt" type="datetime-local" defaultValue={startWall} required={!wholeEvent} /></label>
        <label>Closes in {event.timeZone}<input name="endsAt" type="datetime-local" defaultValue={endWall} required={!wholeEvent} /></label>
      </div>
      {repeatedLocalTime(openingWall, event.timeZone) &&
        <label>Opening UTC offset for the repeated time<input name="startOffset" placeholder="-04:00" key={openingWall} defaultValue={openingWall === startWall ? startOffset : ''} /></label>}
      {repeatedLocalTime(closingWall, event.timeZone) &&
        <label>Closing UTC offset for the repeated time<input name="endOffset" placeholder="-05:00" key={closingWall} defaultValue={closingWall === endWall ? endOffset : ''} /></label>}
    </fieldset>
    <fieldset className="area-fields">
      <legend>What’s available here?</legend>
      <div className="area-options">
        {options.map((tag) => <label className="check" key={tag}>
          <input name="resources" type="checkbox" value={tag} defaultChecked={zone?.resources.includes(tag)} />{resourceLabel(tag)}
        </label>)}
      </div>
      <button className="quiet" type="button" aria-expanded={showOther} onClick={() => setShowOther(!showOther)}>Other resources</button>
      <label hidden={!showOther}>Other resources, separated by commas<input name="otherResources" placeholder="High chair, whiteboard"
        aria-invalid={!!resourceError} aria-describedby={resourceError ? 'area-resource-error' : undefined}
        onChange={() => setResourceError('')} /></label>
      {resourceError && <p id="area-resource-error" role="alert">{resourceError}</p>}
    </fieldset>
    <fieldset className="area-fields">
      <legend>Getting here from check-in</legend>
      <div className="field-grid">
        <label>Travel time from check-in<select value={travelTime} onChange={(e) => {
          setTravelTime(e.target.value);
          setRouteChanged(true);
        }}>
          {Object.entries(travelLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Is the route step-free?<select value={stepFree} onChange={(e) => {
          setStepFree(e.target.value);
          setRouteChanged(true);
        }}>
          <option value="unknown">Not sure</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </select></label>
      </div>
      <p className="muted">{keepPriorConfirmation && !zone?.travelTime
        ? 'This route was already confirmed. Answer both questions to update it.'
        : confirmed ? 'Route qualifies for matching.' : 'Matching needs a step-free route within three minutes.'}</p>
    </fieldset>
    <section className="area-fit" aria-label="Activity fit" aria-live="polite">
      <h4>Activity fit</h4>
      {enabled.length ? <ul>{enabled.map((activity) => {
        const missing = area && activity.requiredResources.filter((tag) => !area.resources.includes(tag));
        const fits = area && fitsActivity(schedule, area, activity);
        return <li key={activity.code + ':' + activity.version}>{activity.name} · {fits ? 'Fits this area'
          : areaCapacity < activity.groupMin ? `Needs ${activity.groupMin} spaces`
          : event.capacity < activity.groupMin ? `Event capacity must be at least ${activity.groupMin}`
          : missing && missing.length ? 'Needs ' + missing.map(resourceLabel).join(', ') : 'Check the area hours'}</li>;
      })}</ul> : <p className="muted">{areaTooSmall ? `Needs ${minimum} spaces`
        : eventTooSmall ? `Event capacity must be at least ${minimum}`
        : 'Enable Conversation starter to check whether it fits.'}</p>}
    </section>
    <ErrorNotice message={error || serverError} />
    <div className="actions">
      <button disabled={busy}>{zone?.approved ? 'Save area' : 'Save and approve area'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Close area form</button>
    </div>
  </form>;
}

export function ActivitySetup({ event, busy, serverError, onChange }: {
  event: EventDetails;
  busy: boolean;
  serverError: string;
  onChange: (path: string, values?: Record<string, unknown>, onSaved?: () => void) => void;
}) {
  const [editing, setEditing] = useState<string>();
  const canEdit = event.permissions.includes('edit') && event.state !== 'ENDED' && event.state !== 'CANCELLED';
  const canOperate = event.permissions.includes('operate') && event.state !== 'ENDED' && event.state !== 'CANCELLED';
  const zones = event.activityZones ?? [];
  const selected = zones.find((zone) => zone.id === editing);
  return <section className="subsection" aria-labelledby="activity-zones-title">
    <h3 id="activity-zones-title">Activity areas</h3>
    {!editing && <ErrorNotice message={serverError} />}
    {zones.map((zone) => <div key={zone.id}>
      <p><strong>{zone.name}</strong> · {zone.closed ? 'Closed' : zone.approved ? 'Approved' : 'Awaiting approval'} · capacity {zone.capacity}</p>
      <p>{zone.directions} · {zone.accessibility}</p>
      {zone.meetingPoint && <p className="muted">Uses the check-in spot.{event.state === 'DRAFT' && ' Edit the meeting point to update this area.'}</p>}
      <p>{displayDate(zone.startsAt, event.timeZone)} – {displayDate(zone.endsAt, event.timeZone)}
        {zone.resources.length > 0 && <> · {zone.resources.join(', ')}</>}</p>
      {zone.travelTime && zone.stepFree && <p className="muted">
        {travelLabels[zone.travelTime as keyof typeof travelLabels]} · {stepFreeLabels[zone.stepFree as keyof typeof stepFreeLabels]}
      </p>}
      {zone.approved && !zone.closed && <p>{zone.accessibleRouteConfirmed
        ? 'Accessible route confirmed'
        : 'Confirm only if guests can reach this area from check-in via a step-free route within three minutes.'}</p>}
      <div className="actions">
        {canEdit && event.state === 'DRAFT' && !zone.closed && !zone.meetingPoint &&
          <button className="secondary" disabled={busy} onClick={() => setEditing(zone.id)}>Edit {zone.name}</button>}
        {canEdit && event.state !== 'DRAFT' && zone.approved && !zone.closed && !zone.accessibleRouteConfirmed &&
          <button className="secondary" disabled={busy}
            onClick={() => onChange('/activity-zones/' + zone.id + '/confirm-route')}>Confirm accessible route to {zone.name}</button>}
        {canOperate && !zone.closed && <button className="secondary" disabled={busy}
          onClick={() => onChange('/activity-zones/' + zone.id + '/close')}>Close {zone.name}</button>}
      </div>
    </div>)}
    {canEdit && event.state === 'DRAFT' && <button className="secondary" disabled={busy}
      onClick={() => setEditing('new')}>Add activity area</button>}
    {editing && canEdit && event.state === 'DRAFT' && <ZoneForm key={editing} event={event} zone={selected} busy={busy} serverError={serverError}
      onSave={(values) => onChange('/activity-zones', values, () => setEditing(undefined))} onCancel={() => setEditing(undefined)} />}
    <h3 id="activity-library-title">Activity settings</h3>
    <p className="muted">Automatic matching supports Conversation starter and Table trivia for crews of two.</p>
    {(event.activities ?? []).map((activity) => <div key={activity.code + ':' + activity.version}>
      <p><strong>{activity.name}</strong> · {activity.durationMinutes} min · {activity.groupMin}–{activity.groupMax} participants
        {!supportsAutomaticMatching(activity) && ' · No automatic matching'}
        {' · '}{activity.suspended ? 'Suspended' : activity.enabled ? 'Enabled' : 'Disabled'}</p>
      <details>
        <summary>Details</summary>
        <p>{activity.accessibility}</p>
      </details>
      {activity.requiredResources.length > 0 && <p className="muted">Requires {activity.requiredResources.join(', ')}</p>}
      <div className="actions">
        {canEdit && event.state === 'DRAFT' && !activity.suspended && <button className="secondary" disabled={busy} onClick={() => onChange('/activities', {
          code: activity.code, version: activity.version, action: activity.enabled ? 'disable' : 'enable',
        })}>{activity.enabled ? 'Disable' : 'Enable'} {activity.name}</button>}
        {canOperate && activity.enabled && (event.state !== 'DRAFT' || activity.suspended) && <button className="secondary" disabled={busy}
          onClick={() => onChange('/activities', {
            code: activity.code, version: activity.version, action: activity.suspended ? 'resume' : 'suspend',
          })}>{activity.suspended ? 'Resume' : 'Pause'} {activity.name}</button>}
      </div>
    </div>)}
  </section>;
}
