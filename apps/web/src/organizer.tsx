import { ActivitySetup } from './activity-setup.js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  api, ApiError, displayDate, displaySchedule, useAction, useMutation, type DraftValues, type EventDetails,
  type EventSummary, type Organization, type Session,
} from './demo-api.js';
import { DemoLayout, ErrorNotice, StateLabel } from './demo-layout.js';
import { EventForm } from './event-form.js';

const transitions = {
  PUBLISHED: [['open_check_in', 'Open check-in']],
  LIVE: [['pause', 'Pause check-in'], ['end', 'End event']],
  PAUSED: [['resume', 'Resume check-in'], ['end', 'End event']],
} as const;

function GuestLink({ link, hosted, staging }: { link: string; hosted: boolean; staging: boolean }) {
  const [qr, setQr] = useState('');
  const [notice, setNotice] = useState('');
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    setQr('');
    setNotice('');
    void import('qrcode').then(({ toDataURL }) => toDataURL(link, { width: 200, margin: 3 }))
      .then((png) => { if (mounted) setQr(png); })
      .catch(() => { if (mounted) setNotice('The guest link is ready to copy. The QR code could not load.'); });
    return () => { mounted = false; };
  }, [link]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice('Guest link copied.');
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice('The link is selected. Press Control+C or Command+C to copy it.');
    }
  }

  return (
    <div className="guest-link">
      <div>
        <label>Guest link<input ref={field} readOnly value={link} onFocus={(e) => e.currentTarget.select()} /></label>
        <button className="secondary" type="button" onClick={() => void copy()}>Copy guest link</button>
        <p className="muted">{staging
          ? 'Have guest testers sign in to staging in their own browser session before opening the link.'
          : hosted ? 'Share this link or QR code with invited guests. Check-in is self-reported.'
            : 'Open the link in a private window on this computer. Anyone with the link can share it. Check-in is self-reported.'}</p>
        <p className="muted" role="status">{notice}</p>
      </div>
      {qr && <img className="qr" src={qr} width="160" height="160" alt="QR code for the guest link" />}
    </div>
  );
}

function EventPanel({ event, busy, link, hosted, staging, onEdit, onRefresh, onPublish, onTransition, onInvite, onRevoke, onAttendanceRevoke, onSetup }: {
  event: EventDetails; busy: boolean; link?: string; onEdit: () => void; onRefresh: () => void; onPublish: () => void;
  onSetup: (path: string, values?: Record<string, unknown>, onSaved?: () => void) => void;
  hosted: boolean; staging: boolean; onAttendanceRevoke: (reference: string) => void;
  onTransition: (action: string) => void; onInvite: (minutes: string, code: string) => void; onRevoke: () => void;
}) {
  const [code, setCode] = useState('');
  const [expiry, setExpiry] = useState('');
  const [reference, setReference] = useState('');
  const terminal = event.state === 'ENDED' || event.state === 'CANCELLED';
  const canInvite = event.permissions.includes('invite');
  const canOperate = event.permissions.includes('operate');
  const allowedActions = transitions[event.state as keyof typeof transitions] ?? [];
  const pastEnd = event.serverNow >= event.endsAt;
  const beforeStart = event.serverNow < event.startsAt;
  const checkInCapacity = Math.min(event.capacity, event.zone?.capacity ?? event.capacity);

  function handleInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onInvite(expiry, code);
  }

  return (
    <section className="panel" aria-labelledby="event-title">
      <div className="section-top"><StateLabel state={event.state} /><button className="quiet" type="button" onClick={onRefresh} disabled={busy}>Refresh event</button></div>
      <h2 className="event-title" id="event-title">{event.title}</h2>
      <p className="muted schedule">{displaySchedule(event)}</p>
      <div className="count-line">
        <span><strong data-testid="check-in-count">{event.checkedInCount}</strong> checked in</span>
        <span className="muted">{checkInCapacity} check-in capacity</span>
      </div>
      {event.zone && <p><strong>{event.zone.name}</strong> <span className="muted">· {event.zone.directions}</span></p>}
      <div className="actions">
        {event.state === 'DRAFT' && event.permissions.includes('edit') && <>
          <button type="button" disabled={busy} onClick={onPublish}>Publish</button>
          <button className="secondary" type="button" disabled={busy} onClick={onEdit}>Edit draft</button>
        </>}
        {canOperate && allowedActions.map(([action, label]) => {
          const opening = action === 'open_check_in' || action === 'resume';
          return <button className={opening ? undefined : 'secondary'} key={action} type="button"
            disabled={busy || (opening && pastEnd)} onClick={() => onTransition(action)}>{label}</button>;
        })}
        {canOperate && !terminal && <button className="quiet" type="button" disabled={busy} onClick={() => onTransition('cancel')}>Cancel event</button>}
      </div>
      {beforeStart && event.state === 'PUBLISHED' && <p className="muted">Check-in opens during the scheduled event.</p>}
      {pastEnd && !terminal && <p className="muted">The scheduled check-in period has ended.</p>}
      <ActivitySetup event={event} busy={busy} onChange={onSetup} />
      {canInvite && event.state !== 'DRAFT' && (
        <section className="subsection" aria-labelledby="guest-link-title">
          <h3 id="guest-link-title">Guest access</h3>
          {event.invitation && (
            <p className="muted">Link expires {displayDate(event.invitation.expiresAt, event.timeZone)}
              {event.invitation.hasEntryCode ? ' · Entry code required' : ''}</p>
          )}
          {event.invitation && !link && !terminal && !pastEnd && <p role="status">
            This link was already issued and can’t be shown again. Select Rotate guest link to replace it with a new one.
          </p>}
          {!terminal && !pastEnd && <form onSubmit={handleInvite}>
            <div className="field-grid">
              <label>Entry code (optional)
                <input type="text" autoComplete="off" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
                  placeholder="Six digits" value={code} onChange={(e) => setCode(e.target.value)} />
              </label>
              <label>Expires in minutes (optional)
                <input type="number" min="1" max="10080" placeholder="At event end" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
              </label>
            </div>
            <div className="actions">
              <button className="secondary" disabled={busy}>{event.invitation ? 'Rotate guest link' : 'Issue guest link'}</button>
              {event.invitation && <button type="button" className="quiet" disabled={busy} onClick={onRevoke}>Revoke guest link</button>}
            </div>
          </form>}
          {event.invitation && (terminal || pastEnd) &&
            <button type="button" className="quiet" disabled={busy} onClick={onRevoke}>Revoke guest link</button>}
          {link && !terminal && !pastEnd && <GuestLink link={link} hosted={hosted} staging={staging} />}
        </section>
      )}
      {hosted && event.permissions.includes('revoke_attendance') && event.state !== 'DRAFT' &&
        <form className="subsection" onSubmit={(e) => {
          e.preventDefault();
          onAttendanceRevoke(reference.trim().toLowerCase());
        }}>
          <label>Check-in reference
            <input value={reference} onChange={(e) => setReference(e.target.value)} required autoComplete="off"
              maxLength={36} pattern="[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}" />
          </label>
          <div className="actions"><button className="secondary" disabled={busy}>Revoke check-in</button></div>
        </form>}
    </section>
  );
}

export function OrganizerPage({ hosted, staging }: { hosted: boolean; staging: boolean }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organization, setOrganization] = useState<Organization>();
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [event, setEvent] = useState<EventDetails>();
  const [editing, setEditing] = useState<'new' | 'edit' | null>(null);
  const [addingOrganization, setAddingOrganization] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [invitation, setInvitation] = useState<{ id: string; link: string }>();
  const mutate = useMutation();
  const action = useAction((error) => {
    if (error instanceof ApiError && error.status === 401) setSession(null);
  });

  function resetEvent() {
    setEvent(undefined);
    setEditing(null);
    setInvitation(undefined);
  }

  async function choose(org?: Organization) {
    const list = org ? await api<EventSummary[]>('/organizations/' + org.id + '/events') : [];
    setOrganization(org);
    setEvents(list);
    resetEvent();
    if (org) sessionStorage.setItem('catalyst_organization', org.id);
  }

  async function openDashboard(user: Session) {
    const orgs = await api<Organization[]>('/organizations');
    setOrganizations(orgs);
    await choose(orgs.find((org) => org.id === sessionStorage.getItem('catalyst_organization')) ?? orgs[0]);
    setSession(user);
  }

  useEffect(() => {
    void action.run(async () => {
      try {
        const existing = await api<Session>('/session').catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 401) return null;
          throw error;
        });
        if (existing) await openDashboard(existing);
      } finally {
        setLoading(false);
      }
    });
  }, []);

  async function signIn() {
    const user = await api<Session>('/local/organizer-session', { method: 'POST', body: {} });
    await openDashboard(user);
  }

  async function signOut() {
    if (!session) return;
    await api('/session/logout', { method: 'POST', body: {}, csrf: session.csrf });
    setSession(null);
    setAddingOrganization(false);
    setOrganizationName('');
    resetEvent();
  }

  async function addOrganization(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!session) return;
    await action.run(async () => {
      const created = await mutate<Organization>('/organizations', {
        method: 'POST', body: { name: organizationName }, csrf: session.csrf,
      });
      setOrganizations((current) => [...current.filter((org) => org.id !== created.id), created]);
      await choose(created);
      setOrganizationName('');
      setAddingOrganization(false);
    });
  }

  function showEvent(updated: EventDetails) {
    setEvent(updated);
    setEvents((current) => [updated, ...current.filter((item) => item.id !== updated.id)].sort((a, b) => b.startsAt.localeCompare(a.startsAt)));
    if (updated.link && updated.invitation) setInvitation({ id: updated.invitation.id, link: updated.link });
  }

  function selectEvent(id: string) {
    void action.run(async () => {
      showEvent(await api<EventDetails>('/events/' + id));
      setEditing(null);
    });
  }

  function saveDraft(draft: DraftValues) {
    if (!session || !organization) return;
    void action.run(async () => {
      const isEdit = editing === 'edit' && event;
      const saved = isEdit
        ? await mutate<EventDetails>('/events/' + isEdit.id, {
          method: 'PATCH', body: { ...draft, expectedRevision: isEdit.revision }, csrf: session.csrf,
        })
        : await mutate<EventDetails>('/events', {
          method: 'POST', body: { ...draft, organizationId: organization.id }, csrf: session.csrf,
        });
      setEditing(null);
      showEvent(saved);
    });
  }

  function updateEvent(path: string, values: Record<string, unknown> = {}, remove = false, onSaved?: () => void) {
    if (!session || !event) return;
    void action.run(async () => {
      const updated = await mutate<EventDetails>('/events/' + event.id + path, remove
        ? { method: 'DELETE', csrf: session.csrf, revision: event.revision }
        : { method: 'POST', body: { ...values, expectedRevision: event.revision }, csrf: session.csrf });
      const replayedInvitation = path === '/join-invitation' && !remove && !updated.link;
      showEvent(replayedInvitation ? await api<EventDetails>('/events/' + event.id) : updated);
      onSaved?.();
    });
  }

  async function demoClock() {
    let now = '';
    await action.run(async () => { now = (await api<Session>('/session')).serverNow; });
    return now;
  }

  if (!session) return (
    <DemoLayout narrow staging={staging}>
      <section className="panel welcome">
        <h1>Organizer</h1>
        {!hosted && <p className="muted">Create an event and try guest check-in on this computer.</p>}
        <ErrorNotice message={action.error} />
        {hosted
          ? loading ? <p role="status">Checking sign-in…</p>
            : <a className="button" href="/auth/organizer/start">Sign in as organizer</a>
          : <button onClick={() => void action.run(signIn)} disabled={loading || action.busy}>
            {loading ? 'Checking sign-in…' : 'Sign in as demo organizer'}
          </button>}
      </section>
    </DemoLayout>
  );

  return (
    <DemoLayout staging={staging} actions={<><span className="muted">{session.displayName}</span>
      <button className="quiet" type="button" disabled={action.busy} onClick={() => void action.run(signOut)}>Sign out</button></>}>
      <div className="section-top dashboard-title">
        <h1>Organizer</h1>
        <button className="secondary" type="button" onClick={() => setAddingOrganization(!addingOrganization)}
          disabled={action.busy}>{addingOrganization ? 'Close organization form' : 'New organization'}</button>
      </div>
      <ErrorNotice message={action.error} />
      {addingOrganization && <form className="panel organization-form" onSubmit={(e) => void addOrganization(e)}>
        <label>Organization name<input value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} required maxLength={100} /></label>
        <button disabled={action.busy}>Create organization</button>
      </form>}
      <div className="dashboard">
        <aside className="panel event-list" aria-labelledby="events-title">
          {organizations.length > 0 && <label>Organization
            <select value={organization?.id ?? ''} disabled={action.busy}
              onChange={(e) => {
                const selected = organizations.find((org) => org.id === e.target.value);
                void action.run(() => choose(selected));
              }}>
              {organizations.map((org) => <option value={org.id} key={org.id}>{org.name}</option>)}
            </select></label>}
          <div className="section-top"><h2 id="events-title">Events</h2>
            {organization?.role === 'owner' && <button type="button" disabled={action.busy}
              onClick={() => { action.setError(''); resetEvent(); setEditing('new'); }}>New event</button>}
          </div>
          {events.length === 0 && <p className="muted">{organization ? 'No events yet.' : 'Create an organization to get started.'}</p>}
          <ul>{events.map((item) => <li key={item.id}>
            <button type="button" className="event-list-item" aria-current={event?.id === item.id ? 'true' : undefined}
              disabled={action.busy} onClick={() => selectEvent(item.id)}>
              <span>{item.title}</span><StateLabel state={item.state} />
            </button>
          </li>)}</ul>
        </aside>
        {editing ? <EventForm key={editing === 'new' ? 'new' : event?.id} event={editing === 'edit' ? event : undefined}
          busy={action.busy} onFill={hosted ? undefined : demoClock} onSave={saveDraft} onClose={() => setEditing(null)} />
          : event ? <EventPanel key={event.id} event={event} busy={action.busy} hosted={hosted} staging={staging}
            link={event.invitation?.id === invitation?.id ? invitation?.link : undefined}
            onEdit={() => setEditing('edit')} onRefresh={() => selectEvent(event.id)}
            onPublish={() => updateEvent('/publish')} onTransition={(next) => updateEvent('/state', { action: next })}
            onInvite={(minutes, code) => updateEvent('/join-invitation', {
              ...(minutes ? { expiresInMinutes: Number(minutes) } : {}),
              ...(code ? { entryCode: code } : {}),
            })}
            onSetup={(path, values, onSaved) => updateEvent(path, values, false, onSaved)}
            onAttendanceRevoke={(id) => updateEvent('/attendance/' + id + '/revoke')}
            onRevoke={() => updateEvent('/join-invitation', {}, true)} />
          : <section className="panel empty-event"><h2>{events.length ? 'Select an event' : 'Your event goes here'}</h2>
            <p className="muted">{events.length ? 'Open an event to manage check-in and guest access.' : 'Create a draft to set the schedule and meeting point.'}</p></section>}
      </div>
    </DemoLayout>
  );
}
