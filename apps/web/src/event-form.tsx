import { useState, type FormEvent } from 'react';
import { type DraftValues, type EventDetails } from './demo-api.js';
import { ErrorNotice } from './demo-layout.js';
import { eventTime, timeZoneOffset, utcInstant } from './event-time.js';

type FormValues = {
  title: string; category: string; timeZone: string; startsAt: string; endsAt: string;
  startOffset: string; endOffset: string; capacity: string; zoneName: string; directions: string;
  accessibility: string; zoneCapacity: string; approved: boolean; activityEnabled: boolean;
};

function formValues(event?: EventDetails): FormValues {
  const timeZone = event?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
  return {
    title: event?.title ?? '', category: event?.category ?? '', timeZone,
    startsAt: event ? eventTime(event.startsAt, timeZone) : '',
    endsAt: event ? eventTime(event.endsAt, timeZone) : '',
    startOffset: event ? timeZoneOffset(event.startsAt, timeZone) : '',
    endOffset: event ? timeZoneOffset(event.endsAt, timeZone) : '',
    capacity: String(event?.capacity ?? ''),
    zoneName: event?.zone?.name ?? '', directions: event?.zone?.directions ?? '',
    accessibility: event?.zone?.accessibility ?? '', zoneCapacity: String(event?.zone?.capacity ?? ''),
    approved: event?.zone?.approved ?? false, activityEnabled: event?.activityEnabled ?? false,
  };
}

export function EventForm({ event, busy, onFill, onSave, onClose }: {
  event?: EventDetails; busy: boolean; onFill?: () => Promise<string>;
  onSave: (draft: DraftValues) => void; onClose: () => void;
}) {
  const [form, setForm] = useState(() => formValues(event));
  const [error, setError] = useState('');
  const [showOffsets, setShowOffsets] = useState(Boolean(form.startOffset || form.endOffset));
  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'startsAt' || key === 'timeZone') next.startOffset = '';
      if (key === 'endsAt' || key === 'timeZone') next.endOffset = '';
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
      startsAt: eventTime(new Date(minutes - 10 * 60_000).toISOString(), timeZone),
      endsAt: eventTime(new Date(minutes + 60 * 60_000).toISOString(), timeZone),
      startOffset: timeZoneOffset(new Date(minutes - 10 * 60_000).toISOString(), timeZone),
      endOffset: timeZoneOffset(new Date(minutes + 60 * 60_000).toISOString(), timeZone),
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
      startsAt = utcInstant(form.startsAt, form.timeZone.trim(), form.startOffset.trim());
      endsAt = utcInstant(form.endsAt, form.timeZone.trim(), form.endOffset.trim());
    } catch (failure) {
      setShowOffsets(true);
      setError((failure as Error).message);
      return;
    }
    const hasZone = form.zoneName.trim() || form.directions.trim() || form.accessibility.trim() || form.zoneCapacity || form.approved;
    onSave({
      title: form.title, category: form.category, timeZone: form.timeZone.trim(), startsAt, endsAt,
      capacity: Number(form.capacity), activityEnabled: form.activityEnabled,
      zone: hasZone ? {
        name: form.zoneName, directions: form.directions, accessibility: form.accessibility,
        capacity: Number(form.zoneCapacity), approved: form.approved,
      } : null,
    });
  }

  return (
    <section className="panel" aria-labelledby="event-form-title">
      <div className="section-top">
        <h2 id="event-form-title">{event ? 'Edit draft' : 'New event'}</h2>
        {onFill && <button className="secondary" type="button" disabled={busy} onClick={() => void fill()}>Use demo values</button>}
      </div>
      <ErrorNotice message={error} />
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>Event details</legend>
          <div className="field-grid">
            <label className="wide">Event title<input value={form.title} onChange={(e) => update('title', e.target.value)} required maxLength={120} /></label>
            <label>Category<input value={form.category} onChange={(e) => update('category', e.target.value)} required maxLength={80} /></label>
            <label>Event capacity<input type="number" min="1" max="200" value={form.capacity} onChange={(e) => update('capacity', e.target.value)} required /></label>
            <label>Starts at<input type="datetime-local" step="0.001" value={form.startsAt} onChange={(e) => update('startsAt', e.target.value)} required /></label>
            <label>Ends at<input type="datetime-local" step="0.001" value={form.endsAt} onChange={(e) => update('endsAt', e.target.value)} required /></label>
            <label className="wide">IANA time zone<input value={form.timeZone} onChange={(e) => update('timeZone', e.target.value)} required placeholder="America/New_York" maxLength={100} /></label>
          </div>
          <details open={showOffsets} onToggle={(e) => setShowOffsets(e.currentTarget.open)}>
            <summary>Time zone offsets</summary>
            <p className="muted">Enter an offset when a clock change makes a local time occur twice.</p>
            <div className="field-grid">
              <label>Start offset<input placeholder="-04:00" value={form.startOffset} onChange={(e) => update('startOffset', e.target.value)} maxLength={6} /></label>
              <label>End offset<input placeholder="-05:00" value={form.endOffset} onChange={(e) => update('endOffset', e.target.value)} maxLength={6} /></label>
            </div>
          </details>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Public meeting point</legend>
          <div className="field-grid">
            <label>Meeting point name<input value={form.zoneName} onChange={(e) => update('zoneName', e.target.value)} maxLength={120} /></label>
            <label>Meeting point capacity<input type="number" min="1" max="200" value={form.zoneCapacity} onChange={(e) => update('zoneCapacity', e.target.value)} /></label>
            <label>Directions<input value={form.directions} onChange={(e) => update('directions', e.target.value)} maxLength={300} /></label>
            <label>Accessibility information<input value={form.accessibility} onChange={(e) => update('accessibility', e.target.value)} maxLength={300} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={form.approved} onChange={(e) => update('approved', e.target.checked)} />Approve the public meeting point</label>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Activity</legend>
          <label className="check"><input type="checkbox" disabled={event?.activities?.some((activity) => activity.code === 'conversation-starter' && activity.version === 1 && activity.suspended)} checked={form.activityEnabled} onChange={(e) => update('activityEnabled', e.target.checked)} />Enable Conversation starter</label>
          <p className="muted">Five minutes for two to four people. A seated option is available.</p>
        </fieldset>
        <div className="actions">
          <button disabled={busy}>{event ? 'Save changes' : 'Save draft'}</button>
          <button className="secondary" type="button" disabled={busy} onClick={onClose}>Back to events</button>
        </div>
      </form>
    </section>
  );
}
