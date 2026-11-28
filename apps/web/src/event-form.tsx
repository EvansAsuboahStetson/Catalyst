import { useState, type FormEvent } from 'react';
import { minimumGroupSize, type DraftValues, type EventDetails } from './demo-api.js';
import { ErrorNotice } from './demo-layout.js';
import { eventTime, repeatedLocalTime, timeZoneOffset, utcInstant } from './event-time.js';

type FormValues = {
  title: string; category: string; timeZone: string; startsAt: string; length: string;
  startOffset: string; capacity: string; zoneName: string; directions: string;
  accessibility: string; zoneCapacity: string;
};

function formValues(event?: EventDetails): FormValues {
  const timeZone = event?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
  const nextHour = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000).toISOString();
  return {
    title: event?.title ?? '', category: event?.category ?? 'Community', timeZone,
    startsAt: eventTime(event?.startsAt ?? nextHour, timeZone).slice(0, 16),
    length: String(event ? Math.max(1, Math.round((Date.parse(event.endsAt) - Date.parse(event.startsAt)) / 60_000)) : 120),
    startOffset: event ? timeZoneOffset(event.startsAt, timeZone) : '',
    capacity: String(event?.capacity ?? 20),
    zoneName: event?.zone?.name ?? '', directions: event?.zone?.directions ?? '',
    accessibility: event?.zone?.accessibility ?? '', zoneCapacity: String(event?.zone?.capacity ?? ''),
  };
}

export function EventForm({ event, catalogMinimum, busy, serverError, onFill, onSave, onClose }: {
  event?: EventDetails; catalogMinimum?: number | null; busy: boolean; serverError?: string; onFill?: () => Promise<string>;
  onSave: (draft: DraftValues) => void; onClose: () => void;
}) {
  const [form, setForm] = useState(() => formValues(event));
  const minimum = minimumGroupSize(event?.activities, catalogMinimum);
  const eventTooSmall = minimum !== null && Number(form.capacity) > 0 && Number(form.capacity) < minimum;
  const meetingCapacity = Number(form.zoneCapacity || form.capacity);
  const meetingPointTooSmall = minimum !== null && meetingCapacity > 0 && meetingCapacity < minimum;
  const linkedArea = event?.activityZones?.some((area) => area.meetingPoint && !area.closed) ?? false;
  const [useMeetingPoint, setUseMeetingPoint] = useState(linkedArea);
  const [seatingConfirmed, setSeatingConfirmed] = useState(linkedArea);
  const [error, setError] = useState('');
  const maxLengthMinutes = Math.max(1440, Number(formValues(event).length));
  const repeated = repeatedLocalTime(form.startsAt, form.timeZone);
  const zones = [...new Set([formValues(event).timeZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])];
  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    if (key === 'zoneName' || key === 'directions' || key === 'accessibility') setSeatingConfirmed(false);
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'startsAt' || key === 'timeZone') next.startOffset = '';
      return next;
    });
  }

  async function fill() {
    if (!onFill) return;
    setError('');
    const now = Date.parse(await onFill());
    if (!Number.isFinite(now)) return;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
    const minutes = Math.floor(now / 60_000) * 60_000;
    setForm((current) => ({
      ...current,
      title: current.title.trim() ? current.title : 'Community coffee meetup',
      category: 'Community', timeZone, capacity: '20',
      startsAt: eventTime(new Date(minutes - 10 * 60_000).toISOString(), timeZone).slice(0, 16),
      length: '70',
      startOffset: timeZoneOffset(new Date(minutes - 10 * 60_000).toISOString(), timeZone),
      zoneName: 'Main lobby', directions: 'Meet by the seating area inside the main entrance.',
      accessibility: 'Step-free entrance and nearby seating.', zoneCapacity: '20',
    }));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    let startsAt: string;
    let endsAt: string;
    try {
      if (!zones.includes(form.timeZone)) throw new Error('Choose a time zone from the list.');
      const original = event && formValues(event);
      const sameStart = event && original && form.startsAt === original.startsAt
        && form.timeZone === original.timeZone && form.startOffset === original.startOffset;
      startsAt = sameStart ? event.startsAt : utcInstant(form.startsAt, form.timeZone, repeated ? form.startOffset.trim() : '');
      endsAt = sameStart && original.length === form.length ? event.endsAt
        : new Date(Date.parse(startsAt) + Number(form.length) * 60_000).toISOString();
    } catch (failure) {
      setError((failure as Error).message);
      return;
    }
    const hasZone = form.zoneName.trim() || form.directions.trim() || form.accessibility.trim() || form.zoneCapacity;
    onSave({
      title: form.title, category: form.category, timeZone: form.timeZone.trim(), startsAt, endsAt,
      capacity: Number(form.capacity), activityEnabled: event?.activityEnabled ?? false, useMeetingPoint,
      ...(useMeetingPoint ? { meetingPointSeatingConfirmed: seatingConfirmed } : {}),
      zone: hasZone ? {
        name: form.zoneName, directions: form.directions, accessibility: form.accessibility,
        capacity: Number(form.zoneCapacity || form.capacity), approved: true,
      } : null,
    });
  }

  return (
    <section className="panel" aria-labelledby="event-form-title">
      <div className="section-top">
        <h2 id="event-form-title">{event ? 'Edit draft' : 'New event'}</h2>
        {onFill && <button className="secondary" type="button" disabled={busy} onClick={() => void fill()}>Use demo values</button>}
      </div>

      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>Event details</legend>
          <div className="field-grid">
            <label className="wide">Event title<input value={form.title} onChange={(e) => update('title', e.target.value)} required maxLength={120} /></label>
            <label>Date<input type="date" value={form.startsAt.slice(0, 10)} onChange={(e) => update('startsAt', e.target.value + 'T' + form.startsAt.slice(11))} required /></label>
            <label>Start time<input type="time" value={form.startsAt.slice(11)} onChange={(e) => update('startsAt', form.startsAt.slice(0, 10) + 'T' + e.target.value)} required /></label>
            <label>Length in minutes<input type="number" min="1" max={maxLengthMinutes} value={form.length} onChange={(e) => update('length', e.target.value)} required /></label>
            <label>Time zone<input list="event-time-zones" value={form.timeZone} onChange={(e) => update('timeZone', e.target.value)} required /></label>
            <datalist id="event-time-zones">{zones.map((zone) => <option key={zone} value={zone} />)}</datalist>
            {repeated && <label>Start UTC offset for the repeated time<input placeholder="-04:00" value={form.startOffset}
              onChange={(e) => update('startOffset', e.target.value)} maxLength={6} required /></label>}
            <label>Event capacity<input type="number" min="1" max="200" value={form.capacity} onChange={(e) => update('capacity', e.target.value)}
              aria-describedby={eventTooSmall ? 'event-capacity-warning' : undefined} required />
              {eventTooSmall && <span className="muted" id="event-capacity-warning">Activities need at least {minimum} people.</span>}
            </label>
          </div>
          <details><summary>More options</summary>
            <label>Category<input value={form.category} onChange={(e) => update('category', e.target.value)} required maxLength={80} /></label>
          </details>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Public meeting point</legend>
          <div className="field-grid">
            <label>Meeting point name<input value={form.zoneName} required={useMeetingPoint} onChange={(e) => update('zoneName', e.target.value)} maxLength={120} /></label>
            <label>Meeting point capacity<input type="number" min="1" max="200" value={form.zoneCapacity} onChange={(e) => update('zoneCapacity', e.target.value)}
              aria-describedby={meetingPointTooSmall ? 'meeting-point-capacity-warning' : undefined} />
              {meetingPointTooSmall && <span className="muted" id="meeting-point-capacity-warning">Activities at the meeting point need at least {minimum} spaces.</span>}
            </label>
            <label>Directions<input value={form.directions} required={useMeetingPoint} onChange={(e) => update('directions', e.target.value)} maxLength={300} /></label>
            <label>Accessibility information<input value={form.accessibility} required={useMeetingPoint} onChange={(e) => update('accessibility', e.target.value)} maxLength={300} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={useMeetingPoint}
            onChange={(e) => setUseMeetingPoint(e.target.checked)} />Also use {form.zoneName.trim() || 'the check-in spot'} for activities</label>
          {useMeetingPoint && <label className="check"><input type="checkbox" required checked={seatingConfirmed}
            onChange={(e) => setSeatingConfirmed(e.target.checked)} />There is accessible seating and room for at least two people at check-in.</label>}
        </fieldset>
        <ErrorNotice message={error || serverError || ''} />
        <div className="actions">
          <button disabled={busy}>{event ? 'Save changes' : 'Save draft'}</button>
          <button className="secondary" type="button" disabled={busy} onClick={onClose}>Back to events</button>
        </div>
      </form>
    </section>
  );
}
