import { EventAnalytics } from './event-analytics.js';
import { OrganizerSafety } from './safety.js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ActivitySetup } from './activity-setup.js';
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

function PublishChecklist({ readiness, canEdit, busy, onEdit }: {
  readiness: NonNullable<EventDetails['readiness']>; canEdit: boolean; busy: boolean; onEdit: () => void;
}) {
  return <section className="subsection publish-checklist" aria-labelledby="publish-checklist-title">
    <h3 id="publish-checklist-title">Before you publish</h3>
    <ul>
      <li>
        <strong>{readiness.meetingPointError ? 'Meeting point needs approval' : 'Meeting point approved'}</strong>
        {readiness.meetingPointError && <p>{readiness.meetingPointError}{canEdit && <>
          {' '}<button className="quiet" type="button" disabled={busy} onClick={onEdit}>Edit meeting point</button>
        </>}</p>}
      </li>
      <li>
        <strong>{readiness.activityError ? 'Activity required' : 'Activity enabled'}</strong>
        {readiness.activityError && <p>{readiness.activityError} <a href="#activity-library-title">Review activities</a></p>}
      </li>
      <li>
        <strong>{readiness.areaError ? 'Compatible area required'
          : readiness.activityError ? 'Enable an activity to check area fit' : 'An area fits an activity'}</strong>
        {readiness.areaError && <p>{readiness.areaError}{' '}
          {canEdit && readiness.areaNeedsDraftEdit &&
            <button className="quiet" type="button" disabled={busy} onClick={onEdit}>Edit draft capacity</button>}
          {canEdit && readiness.areaNeedsDraftEdit && readiness.areaNeedsAreaEdit && ' · '}
          {(readiness.areaNeedsAreaEdit ?? !readiness.areaNeedsDraftEdit) && <a href="#activity-zones-title">Review activity areas</a>}
        </p>}
      </li>
      <li>
        <strong>{readiness.matchingReady ? 'Matching setup ready' : 'Matching setup incomplete'}</strong>
        {!readiness.matchingReady && <p>Optional. {readiness.matchingIssue ?? 'Review the activity and area to set up matching.'}
          {canEdit && readiness.matchingNeedsMeetingPoint && <>{' '}<button className="quiet" type="button" disabled={busy} onClick={onEdit}>Edit meeting point</button> ·</>}
          {' '}<a href="#activity-library-title">Review activities</a> · <a href="#activity-zones-title">Review activity areas</a></p>}
      </li>
    </ul>
  </section>;
}

type GuestLookup = {
  guests: { id: string; displayName: string; checkedInAt: string }[];
  truncated: boolean;
};

function GuestSearch({ event, csrf, busy, onRevoke }: {
  event: EventDetails; csrf: string; busy: boolean; onRevoke: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GuestLookup | null>(null);
  const search = useAction();
  const checkInTime = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium', timeStyle: 'long', timeZone: event.timeZone,
  });

  return (
    <section className="subsection">
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!query.trim()) return;
        void search.run(async () => {
          setResults(null);
          setResults(await api<GuestLookup>('/events/' + event.id + '/attendance/search', {
            method: 'POST', csrf, body: { query: query.trim() },
          }));
        });
      }}>
        <label>Find checked-in guest
          <input type="search" value={query} autoComplete="off" maxLength={80} required disabled={search.busy}
            onChange={(e) => { setQuery(e.target.value); setResults(null); search.setError(''); }} />
        </label>
        <div className="actions"><button className="secondary" disabled={search.busy || busy}>Search</button></div>
      </form>
      <ErrorNotice message={search.error} />
      {results && results.guests.length === 0 && <p role="status">No checked-in guests match that name.</p>}
      {results?.truncated && <p role="status">Showing the first 50 matches. Enter more of the name to narrow the results.</p>}
      {results && results.guests.length > 0 && <ul>
        {results.guests.map((guest) => {
          const checkedInAt = checkInTime.format(new Date(guest.checkedInAt));
          return (
            <li key={guest.id}>
              <strong>{guest.displayName}</strong> · Checked in {checkedInAt}{' '}
              <button type="button" className="secondary" disabled={busy || search.busy} onClick={() => {
                if (window.confirm('Revoke check-in for ' + guest.displayName + ', checked in ' + checkedInAt + '?')) {
                  onRevoke(guest.id);
                }
              }}>Revoke check-in</button>
            </li>
          );
        })}
      </ul>}
    </section>
  );
}

function EventPanel({ event, organizerNow, busy, serverError, setupError, link, hosted, staging, csrf, onEdit, onRefresh, onPublish, onTransition, onInvite, onRevoke, onAttendanceRevoke, onSetup }: {
  event: EventDetails; organizerNow: number; busy: boolean; serverError: string; setupError: string; link?: string; onEdit: () => void; onRefresh: () => void; onPublish: () => void;
  onSetup: (path: string, values?: Record<string, unknown>, onSaved?: () => void) => void;
  hosted: boolean; staging: boolean; csrf: string; onAttendanceRevoke: (reference: string) => void;
  onTransition: (action: string) => void; onInvite: (minutes: string, code: string) => void; onRevoke: () => void;
}) {
  const [code, setCode] = useState('');
  const [expiry, setExpiry] = useState('');
  const [section, setSection] = useState(event.state === 'DRAFT' ? 'setup' : 'overview');
  const [reference, setReference] = useState('');
  const terminal = event.state === 'ENDED' || event.state === 'CANCELLED';
  const canInvite = event.permissions.includes('invite');
  const canOperate = event.permissions.includes('operate');
  const allowedActions = transitions[event.state as keyof typeof transitions] ?? [];
  const pastEnd = organizerNow >= Date.parse(event.endsAt);
  const beforeStart = organizerNow < Date.parse(event.startsAt);
  const canEdit = event.permissions.includes('edit');
  const readiness = event.readiness;
  const publishBlocked = !!(readiness?.meetingPointError || readiness?.activityError || readiness?.areaError);
  const checkInCapacity = Math.min(event.capacity, event.zone?.capacity ?? event.capacity);

  const guestAccess = canInvite && event.state !== 'DRAFT';
  const moderation = event.permissions.includes('moderate') && event.state !== 'DRAFT';
  const attendance = hosted && event.permissions.includes('revoke_attendance') && event.state !== 'DRAFT';

  function handleInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onInvite(expiry, code);
  }

  return (
    <section className="organizer-workspace" aria-labelledby="event-title">
      <div className="panel event-overview" id="event-overview">
        <div className="section-top"><StateLabel state={event.state} checkInClosed={pastEnd} /><button className="quiet" type="button" onClick={onRefresh} disabled={busy}>Refresh event</button></div>
        <h2 className="event-title" id="event-title">{event.title}</h2>
        <p className="muted schedule">{displaySchedule(event)}</p>
        <div className="count-line">
          <span><strong data-testid="check-in-count">{event.checkedInCount}</strong> checked in</span>
          <span className="muted">{checkInCapacity} check-in capacity</span>
          <progress aria-label="Check-in capacity used" value={Math.min(event.checkedInCount, checkInCapacity)}
            max={checkInCapacity} />
        </div>
        <div className="actions">
          {event.state === 'DRAFT' && canEdit && <>
            <button type="button" disabled={busy || publishBlocked} onClick={onPublish}>Publish</button>
            <button className="secondary" type="button" disabled={busy} onClick={onEdit}>Edit draft</button>
          </>}
          {canOperate && allowedActions.map(([action, label]) => {
            const opening = action === 'open_check_in' || action === 'resume';
            return <button className={opening ? undefined : 'secondary'} key={action} type="button"
              disabled={busy || (opening && pastEnd)} onClick={() => onTransition(action)}>{label}</button>;
          })}
          {canOperate && !terminal && <button className="quiet" type="button" disabled={busy} onClick={() => onTransition('cancel')}>Cancel event</button>}
        </div>
        <ErrorNotice message={serverError} />
        {beforeStart && event.state === 'PUBLISHED' && <p className="muted">Check-in opens during the scheduled event.</p>}
        {pastEnd && !terminal && <p className="muted">The scheduled check-in period has ended.</p>}
      </div>
      <nav className="panel event-sections" aria-label="Event sections">
        <button type="button" className="quiet" aria-pressed={section === 'overview'} onClick={() => setSection('overview')}>Overview</button>
        <button type="button" className="quiet" aria-pressed={section === 'setup'} onClick={() => setSection('setup')}>Setup</button>
        {guestAccess && <button type="button" className="quiet" aria-pressed={section === 'access'} onClick={() => setSection('access')}>Guest access</button>}
        {(moderation || attendance) && <button type="button" className="quiet" aria-pressed={section === 'safety'} onClick={() => setSection('safety')}>Safety</button>}
        <button type="button" className="quiet" aria-pressed={section === 'summary'} onClick={() => setSection('summary')}>Event summary</button>
      </nav>
      <section className="panel organizer-card" hidden={section !== 'overview'} aria-labelledby="event-details-title">
        <h3 id="event-details-title">Event details</h3>
        <dl className="organizer-details">
          <div><dt>Meeting point</dt><dd>{event.zone ? event.zone.name + ' · ' + event.zone.directions : 'No meeting point set'}</dd></div>
        </dl>
      </section>
      <div className="organizer-event-grid" hidden={section !== 'setup'}>
        <div className="panel organizer-card">
          <ActivitySetup event={event} busy={busy} serverError={setupError} onChange={onSetup} />
        </div>
        {event.state === 'DRAFT' && readiness && <div className="panel organizer-card"><PublishChecklist readiness={readiness} canEdit={canEdit} busy={busy} onEdit={onEdit} /></div>}
      </div>
      <div className="organizer-safety-grid" hidden={section !== 'safety'}>
        {attendance && <section className="panel organizer-card" id="event-attendance">
          <h3>Guest check-ins</h3>
          <GuestSearch key={event.id + ':' + event.checkedInCount + ':' + event.revision} event={event} csrf={csrf}
            busy={busy} onRevoke={onAttendanceRevoke} />
          <form className="subsection" onSubmit={(e) => {
            e.preventDefault();
            onAttendanceRevoke(reference.trim().toLowerCase());
          }}>
            <label>Guest’s check-in confirmation code
              <input value={reference} onChange={(e) => setReference(e.target.value)} required autoComplete="off"
                maxLength={36} pattern="[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}" />
            </label>
            <div className="actions"><button className="secondary" disabled={busy}>Revoke check-in</button></div>
          </form>
        </section>}
        {moderation && <div className="panel organizer-card" id="event-safety">
          <OrganizerSafety eventId={event.id} canRevoke={event.permissions.includes('revoke_attendance')}
            onRevoke={onAttendanceRevoke} />
        </div>}
      </div>
      <div hidden={section !== 'access'}>
        {guestAccess && (
          <section className="panel organizer-card" aria-labelledby="guest-link-title">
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
      </div>
      <div className="panel organizer-card" id="event-summary" hidden={section !== 'summary'}>
        <EventAnalytics eventId={event.id} />
      </div>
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
  const [clock, setClock] = useState<{ server: number; received: number }>();
  const [elapsedNow, setElapsedNow] = useState(0);
  const organizerNow = Math.max(clock?.server ?? 0, elapsedNow);

  useEffect(() => {
    if (!clock) return;
    const { server, received } = clock;
    let timer: number | undefined;
    const boundaries = events.flatMap((item) => [Date.parse(item.startsAt), Date.parse(item.endsAt)]);
    function update() {
      const now = server + (performance.now() - received);
      setElapsedNow(now);
      const next = Math.min(...boundaries.filter((boundary) => boundary > now));
      if (Number.isFinite(next)) timer = window.setTimeout(update, Math.min(Math.ceil(next - now), 2_147_483_647));
    }
    update();
    return () => window.clearTimeout(timer);
  }, [clock, events]);

  function syncClock(serverNow?: string) {
    const server = Date.parse(serverNow ?? '');
    if (!Number.isFinite(server)) return;
    const received = performance.now();
    setClock((previous) => previous && server < previous.server ? previous : { server, received });
  }
  const [editing, setEditing] = useState<'new' | 'edit' | null>(null);
  const [unavailableLiveEvent, setUnavailableLiveEvent] = useState<string>();
  const [setupAction, setSetupAction] = useState(false);
  const [addingOrganization, setAddingOrganization] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [invitation, setInvitation] = useState<{ id: string; link: string }>();
  const mutate = useMutation();
  const action = useAction((error) => {
    if (error instanceof ApiError && error.status === 401) setSession(null);
  });

  function resetEvent() {
    setUnavailableLiveEvent(undefined);
    setEvent(undefined);
    setEditing(null);
    setInvitation(undefined);
  }

  async function choose(org?: Organization) {
    const list = org ? await api<EventSummary[]>('/organizations/' + org.id + '/events') : [];
    setOrganization(org);
    setEvents(list);
    syncClock(list[0]?.serverNow);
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
    syncClock(updated.serverNow);
    setEvents((current) => [updated, ...current.filter((item) => item.id !== updated.id)].sort((a, b) => b.startsAt.localeCompare(a.startsAt)));
    if (updated.link && updated.invitation) setInvitation({ id: updated.invitation.id, link: updated.link });
  }

  const liveEventId = !editing && !action.busy && event?.state === 'LIVE' && event.id !== unavailableLiveEvent
    && organizerNow < Date.parse(event.endsAt) ? event.id : undefined;
  useEffect(() => {
    if (!liveEventId) return;
    let stopped = false;
    let timer: number | undefined;
    async function refresh() {
      try {
        if (document.visibilityState === 'visible') {
          const updated = await api<EventDetails>('/events/' + liveEventId);
          if (!stopped) showEvent(updated);
        }
      } catch (error) {
        if (!stopped && error instanceof ApiError && (error.status === 401 || error.status === 404)) {
          stopped = true;
          setUnavailableLiveEvent(liveEventId);
        }
      } finally {
        if (!stopped) timer = window.setTimeout(refresh, 5_000);
      }
    }
    timer = window.setTimeout(refresh, 5_000);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [liveEventId]);

  function selectEvent(id: string) {
    setSetupAction(false);
    void action.run(async () => {
      showEvent(await api<EventDetails>('/events/' + id));
      setUnavailableLiveEvent(undefined);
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
    setSetupAction(path.startsWith('/activity-zones') || path === '/activities');
    void action.run(async () => {
      const updated = await mutate<EventDetails>('/events/' + event.id + path, remove
        ? { method: 'DELETE', csrf: session.csrf, revision: event.revision }
        : { method: 'POST', body: { ...values, expectedRevision: event.revision }, csrf: session.csrf });
      const replayedInvitation = path === '/join-invitation' && !remove && !updated.link;
      const oldDraftReplay = updated.state === 'DRAFT' && !updated.readiness;
      showEvent(replayedInvitation || oldDraftReplay ? await api<EventDetails>('/events/' + event.id) : updated);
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
      {(!editing && !event || addingOrganization) && <ErrorNotice message={action.error} />}
      {addingOrganization && <form className="panel organization-form" onSubmit={(e) => void addOrganization(e)}>
        <label>Organization name<input value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} required maxLength={100} /></label>
        <button disabled={action.busy}>Create organization</button>
      </form>}
      <div className="dashboard organizer-dashboard">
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
              <span>{item.title}</span><StateLabel state={item.state} checkInClosed={organizerNow >= Date.parse(item.endsAt)} />
            </button>
          </li>)}</ul>
        </aside>
        {editing ? <EventForm key={editing === 'new' ? 'new' : event?.id} event={editing === 'edit' ? event : undefined} catalogMinimum={session.minimumActivityGroupSize}
          busy={action.busy} serverError={action.error} onFill={hosted ? undefined : demoClock} onSave={saveDraft} onClose={() => setEditing(null)} />
          : event ? <EventPanel csrf={session.csrf} key={event.id} event={event} organizerNow={organizerNow} busy={action.busy} serverError={setupAction ? '' : action.error}
            setupError={setupAction ? action.error : ''} hosted={hosted} staging={staging}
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
