import { PostActivity } from './post-activity.js';
import { GuestSafety } from './safety.js';
import { useEffect, useState, type FormEvent } from 'react';
import {
  api, ApiError, displaySchedule, useAction, useMutation, type GuestOffer, type GuestStatus, type Preview,
} from './demo-api.js';
import { DemoLayout, ErrorNotice, StateLabel } from './demo-layout.js';
import { clearStagingInvitation, readStagingInvitation } from './staging-invitation.js';

export function GuestPage({ eventId, hosted, staging }: { eventId: string; hosted: boolean; staging: boolean }) {
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<Preview>();
  const [status, setStatus] = useState<GuestStatus>();
  const [offer, setOffer] = useState<GuestOffer | null>(null);
  const [duration, setDuration] = useState(15);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [crewCode, setCrewCode] = useState('');
  const [adult, setAdult] = useState(false);
  const [consent, setConsent] = useState(false);
  const action = useAction((error) => {
    if (error instanceof ApiError && error.code === 'CHECK_IN_CLOSED') {
      setPreview((current) => current && { ...current, checkInOpen: false });
    }
  });
  const mutate = useMutation();
  const path = '/events/' + eventId;

  function clearInvitation() {
    if (staging) clearStagingInvitation(sessionStorage, eventId);
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  async function refreshGuest() {
    const active = await api<GuestStatus>(path + '/me').catch((error: unknown) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 404)) return undefined;
      throw error;
    });
    setStatus(active);
    return active;
  }

  async function load() {
    const active = await refreshGuest();
    if (active) {
      clearInvitation();
      return;
    }
    setPreview(undefined);
    const invitation = location.hash.slice(1) || (staging ? readStagingInvitation(sessionStorage, eventId) : undefined);
    const reply = await api<Preview>(path + '/join-preview', invitation
      ? { method: 'POST', body: { token: invitation } } : undefined);
    setConsent(false);
    setPreview(reply);
    if (reply.csrf) clearInvitation();
  }

  useEffect(() => {
    void action.run(async () => {
      try {
        await load();
      } finally {
        setLoading(false);
      }
    });
  }, [eventId]);

  const attendanceId = status?.attendance.id;
  useEffect(() => {
    if (!attendanceId) return;
    let cancelled = false;
    let polling = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (cancelled || polling) return;
      clearTimeout(timer);
      polling = true;
      try {
        if (!document.hidden) {
          const reply = await api<GuestStatus>(path + '/me');
          if (!cancelled) setOffer((current) => current && reply.offer?.id === current.id &&
            (current.revision > reply.offer.revision || (current.revision === reply.offer.revision &&
              ((current.accepted && !reply.offer.accepted) || (current.arrived && !reply.offer.arrived) || (current.done && !reply.offer.done))))
            ? current : reply.offer ?? null);
        }
      } catch (failure) {
        if (!cancelled && failure instanceof ApiError && [401, 404].includes(failure.status)) {
          setOffer(null);
          cancelled = true;
        }
      } finally {
        polling = false;
        if (!cancelled) timer = setTimeout(poll, 3000);
      }
    }
    void poll();
    document.addEventListener('visibilitychange', poll);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [attendanceId, path]);

  function respond(choice: 'accept' | 'decline' | 'arrive' | 'complete' | 'withdraw') {
    if (!status?.guestCsrf || !offer) return;
    const activeOffer = offer;
    void action.run(async () => {
      const responding = choice === 'accept' || choice === 'decline';
      const reply = await mutate<{ offer: GuestOffer }>(path + '/activity-offers/' + activeOffer.id + '/' + (responding ? 'respond' : choice), {
        method: 'POST', csrf: status.guestCsrf,
        body: { expectedRevision: activeOffer.revision, ...(responding ? { action: choice } : {}) },
      });
      setOffer((current) => current?.id === activeOffer.id && current.revision <= reply.offer.revision ? reply.offer : current);
    });
  }

  const socialWindow = status?.socialWindow;
  const crew = status?.crew;
  const expiry = socialWindow?.state === 'OPEN' ? socialWindow.expiresAt : null;
  const serverNow = status?.serverNow;
  useEffect(() => {
    if (!expiry || !serverNow) return;
    const timer = setTimeout(() => {
      setStatus((current) => current?.socialWindow?.expiresAt === expiry
        ? { ...current, availabilityOpen: false, socialWindow: { ...current.socialWindow, state: 'EXPIRED' } }
        : current);
    }, Math.max(0, Date.parse(expiry) - Date.parse(serverNow)));
    return () => clearTimeout(timer);
  }, [expiry, serverNow]);

  const crewExpiry = crew?.availableUntil;
  useEffect(() => {
    if (!crewExpiry || !serverNow) return;
    const timer = setTimeout(() => {
      setStatus((current) => current?.crew?.availableUntil === crewExpiry
        ? { ...current, crew: { ...current.crew, available: false, availableUntil: null } }
        : current);
    }, Math.max(0, Date.parse(crewExpiry) - Date.parse(serverNow)));
    return () => clearTimeout(timer);
  }, [crewExpiry, serverNow]);

  function updateCrew(suffix: '' | '/join' | '/consent' | '/leave' | '/lock' | '/unlock', body: object) {
    if (!status?.guestCsrf) return;
    void action.run(async () => {
      try {
        const result = await mutate<GuestStatus>(path + '/crews' + suffix, {
          method: 'POST', csrf: status.guestCsrf, body,
        });
        setStatus(result);
        setCrewCode('');
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 404 ||
          ['STALE_REVISION', 'ALREADY_IN_CREW', 'CREW_UNAVAILABLE', 'CREW_FORMING'].includes(error.code))) {
          await refreshGuest();
        }
        throw error;
      }
    });
  }

  function updateWindow(operation: 'open' | 'extend' | 'pause' | 'resume' | 'close') {
    if (!status?.guestCsrf || !socialWindow) return;
    void action.run(async () => {
      try {
        setStatus(await mutate<GuestStatus>(path + '/social-window', {
          method: 'PUT', csrf: status.guestCsrf,
          body: {
            action: operation, expectedRevision: socialWindow.revision,
            ...(operation === 'open' || operation === 'extend' ? { minutes: duration } : {}),
          },
        }));
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 404 ||
          error.code === 'STALE_REVISION' || error.code === 'WINDOW_UNAVAILABLE')) {
          await refreshGuest();
        }
        throw error;
      }
    });
  }

  function join(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!preview?.csrf) return;
    void action.run(async () => {
      const result = await mutate<GuestStatus>(path + '/join', {
        method: 'POST', csrf: preview.csrf,
        body: {
          displayName: name, adultAttested: adult, policyAccepted: consent, policyVersion: preview.policyVersion,
          ...(preview.entryCodeRequired ? { entryCode: code } : {}),
        },
      });
      setStatus(result);
      setPreview(undefined);
      setName('');
      setCode('');
    });
  }

  const event = status?.event ?? preview?.event;
  const hasActiveOffer = offer?.state === 'OFFERED' || offer?.state === 'CONFIRMED' || offer?.state === 'IN_PROGRESS';
  const primaryOfferAction =
    offer?.state === 'OFFERED' && !offer.accepted ? { action: 'accept', label: 'Accept' } as const :
    offer?.state === 'CONFIRMED' && offer.arrivalDeadline && !offer.arrived ? { action: 'arrive', label: 'I’m here' } as const :
    offer?.state === 'IN_PROGRESS' && !offer.done ? { action: 'complete', label: 'Mark done' } as const :
    undefined;
  const hubSections = [
    { label: 'Hub', target: 'guest-event' },
    { label: 'Activities', target: hasActiveOffer ? 'guest-offer' : 'guest-activities' },
    { label: 'Safety', target: 'guest-safety' },
  ];
  return (
    <DemoLayout narrow staging={staging}>
      <section className={status ? 'guest-panel companion-hub' : 'panel guest-panel'}>
        <div className={status ? 'panel companion-card' : undefined} id="guest-event" tabIndex={status ? -1 : undefined}>
          {status && <p className="companion-label">Guest hub</p>}
          {event && <StateLabel state={event.state} />}
          <h1>{event?.title ?? 'Guest check-in'}</h1>
          {event && <p className="muted schedule">{displaySchedule(event)}</p>}
          {status && <div className="companion-check-in" role="status">
            <span className="companion-avatar" aria-hidden="true">{Array.from(status.attendance.displayName)[0]?.toUpperCase()}</span>
            <div>
              <p><strong>{status.attendance.displayName}</strong> · Checked in</p>
              {hosted && <details>
                <summary>Check-in confirmation code</summary>
                <code>{status.attendance.id}</code>
              </details>}
            </div>
          </div>}
        </div>
        <ErrorNotice message={action.error} />
        {loading && <p role="status">Checking guest access…</p>}
        {status ? <>
          {offer && <section className={hasActiveOffer ? "panel companion-card companion-offer" : "panel companion-card"} id="guest-offer" tabIndex={-1}>
            <p className="companion-label">{offer.state === 'OFFERED' ? 'Activity invitation' : 'Your activity'}</p>
            <h2>{offer.activity}</h2>
            {offer.state === 'OFFERED' && <>
              <p>Respond by {new Date(offer.deadline).toLocaleTimeString([], { timeZone: status.event.timeZone, hour: 'numeric', minute: '2-digit', second: '2-digit' })}.</p>
              {offer.accepted && <p role="status">Waiting for your crew to respond.</p>}
              <div className="actions">
                <button type="button" className="secondary" disabled={action.busy} onClick={() => respond('decline')}>{offer.accepted ? 'Withdraw' : 'Decline'}</button>
              </div>
            </>}
            {offer.state === 'CONFIRMED' && <>
              <p role="status">Activity confirmed</p>
              <p>{offer.zone} · {offer.directions}</p>
            </>}
            {offer.state === 'CONFIRMED' && offer.arrivalDeadline && <>
              <p>Group code <strong>{offer.groupCode}</strong></p>
              <p>Arrive by {new Date(offer.arrivalDeadline).toLocaleTimeString([], { timeZone: status.event.timeZone })}.</p>
              {offer.arrived && <p role="status">Waiting for your crew to arrive.</p>}
              <div className="actions">
                <button type="button" className="secondary" disabled={action.busy} onClick={() => respond('withdraw')}>Leave activity</button>
              </div>
            </>}
            {offer.state === 'IN_PROGRESS' && <>
              <p role="status">Activity in progress</p>
              <p>{offer.zone} · {offer.directions}</p>
              <p>Group code <strong>{offer.groupCode}</strong></p>
              <p className="companion-activity-prompt">{offer.prompt}</p>
              {offer.finishDeadline && <p>Finish by {new Date(offer.finishDeadline).toLocaleTimeString([], { timeZone: status.event.timeZone })}.</p>}
              {offer.done && <p role="status">Waiting for your crew to finish.</p>}
              <div className="actions">
                <button type="button" className="secondary" disabled={action.busy} onClick={() => respond('withdraw')}>Leave activity</button>
              </div>
            </>}
            {offer.state === 'COMPLETED' && <p role="status">Activity completed.</p>}
            {offer.state === 'ABANDONED' && <p role="status">This activity closed before it was completed.</p>}
            {(offer.state === 'CANCELLED' || offer.state === 'EXPIRED') && <p role="status">This activity offer is no longer available.</p>}
          </section>}
          {socialWindow && status.guestCsrf && (
            <details className="panel companion-card companion-disclosure companion-availability" open={!hasActiveOffer}>
              <summary>Social Window</summary>
              {status.event.state === 'LIVE' && (socialWindow.state === 'CLOSED' || socialWindow.state === 'EXPIRED') && <>
                <p className="companion-availability-intro"><strong>Ready to meet someone?</strong></p>
                <p>Open a Social Window to get an activity invitation. Joining is always your choice.</p>
              </>}
              <div className="section-top">
                <span className={'state ' + (socialWindow.state === 'OPEN' ? 'state-live' : 'state-closed')}>
                  {{ OPEN: 'Open', PAUSED: 'Paused', CLOSED: 'Closed', EXPIRED: 'Expired' }[socialWindow.state]}
                </span>
              </div>
              <p className="muted">{socialWindow.state === 'OPEN' && expiry
                ? 'Available until ' + new Date(expiry).toLocaleTimeString([], { timeZone: status.event.timeZone, hour: 'numeric', minute: '2-digit', second: '2-digit' })
                : { PAUSED: 'Availability paused', EXPIRED: 'Availability expired', CLOSED: 'Availability closed', OPEN: 'Available' }[socialWindow.state]}</p>
              {socialWindow.state === 'OPEN' && <p className="muted">
                {crew && crew.memberCount !== 2 ? 'Activity matching is available for crews of two.'
                  : crew?.available ? 'We’ll look for an activity for your crew.'
                  : crew ? 'Your crew needs everyone’s consent and an open Social Window.'
                  : 'Create or join a crew to get an activity invitation.'}
              </p>}
              <fieldset className="companion-window-actions" disabled={action.busy}>
                {status.event.state === 'LIVE' && socialWindow.state !== 'PAUSED' && (
                  <>
                    <fieldset className="companion-duration">
                      <legend>How much time do you have?</legend>
                      <div>
                        {[15, 30].map((minutes) => <label key={minutes}>
                          <input type="radio" name="window-duration" checked={duration === minutes}
                            onChange={() => setDuration(minutes)} />
                          <span>{minutes} min</span>
                        </label>)}
                      </div>
                    </fieldset>
                    {socialWindow.state === 'OPEN'
                      ? <button type="button" onClick={() => updateWindow('extend')}>Extend Social Window</button>
                      : <button type="button" onClick={() => updateWindow('open')}>Open Social Window</button>}
                  </>
                )}
                {status.event.state === 'LIVE' && socialWindow.state === 'PAUSED' &&
                  <button type="button" onClick={() => updateWindow('resume')}>Resume Social Window</button>}
                {socialWindow.state === 'OPEN' && <button type="button" className="secondary" onClick={() => updateWindow('pause')}>Pause Social Window</button>}
                {(socialWindow.state === 'OPEN' || socialWindow.state === 'PAUSED') &&
                  <button type="button" className="quiet" onClick={() => updateWindow('close')}>Close Social Window</button>}
              </fieldset>
            </details>
          )}
          {status.crewEnabled && status.guestCsrf && (crew || event?.state === 'LIVE') && (
            <details className="panel companion-card companion-disclosure" open={!hasActiveOffer}>
              <summary>Crew</summary>
              <section aria-label="Crew">
                {crew ? (
                  <>
                    <p>{crew.memberCount} of {crew.capacity} members</p>
                    <progress aria-label="Crew membership" value={crew.memberCount} max={crew.capacity} />
                    <p role="status">{crew.locked ? (crew.available ? 'Crew available' : 'Crew unavailable') : 'Crew forming'}</p>
                    {crew.needsReconsent && <p>{crew.locked
                      ? 'The crew changed. Review the crew and consent again.'
                      : 'The crew changed. You can consent again once the crew is locked.'}</p>}
                    {crew.code && <label>Share this crew code
                      <input readOnly value={crew.code} onFocus={(e) => e.currentTarget.select()} />
                    </label>}
                    <p className="muted">{crew.locked
                      ? 'Everyone needs to consent and have an open Social Window for the crew to be available.'
                      : 'Lock the crew when everyone has joined.'}</p>
                    <div className="actions">
                      {crew.locked && (crew.consented || event?.state === 'LIVE') && (
                        <button type="button" disabled={action.busy} onClick={() => updateCrew('/consent', {
                          membershipId: crew.membershipId, membershipRevision: crew.membershipRevision,
                          consentRevision: crew.consentRevision, consented: !crew.consented,
                        })}>{crew.consented ? 'Withdraw crew consent' : 'Consent to crew activities'}</button>
                      )}
                      {(crew.locked || event?.state === 'LIVE') && (
                        <button type="button" className="secondary" disabled={action.busy}
                          onClick={() => updateCrew(crew.locked ? '/unlock' : '/lock', {
                            membershipId: crew.membershipId, membershipRevision: crew.membershipRevision,
                          })}>{crew.locked ? 'Unlock to add members' : 'Lock crew'}</button>
                      )}
                      <button type="button" className="secondary" disabled={action.busy}
                        onClick={() => void action.run(load)}>Refresh crew</button>
                      <button type="button" className="secondary" disabled={action.busy}
                        onClick={() => updateCrew('/leave', { membershipId: crew.membershipId })}>Leave crew</button>
                    </div>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={action.busy} onClick={() => updateCrew('', {})}>Create crew</button>
                    <form onSubmit={(e) => { e.preventDefault(); updateCrew('/join', { code: crewCode }); }}>
                      <label>Crew code
                        <input required maxLength={20} autoComplete="off" spellCheck={false} value={crewCode}
                          disabled={action.busy} onChange={(e) => setCrewCode(e.target.value)} />
                      </label>
                      <button disabled={action.busy}>Join crew</button>
                    </form>
                  </>
                )}
              </section>
            </details>
          )}
        </> : preview?.checkInOpen && preview.csrf ? (
          <form className="subsection" onSubmit={join}>
            <h2>Join this event</h2>
            <p className="muted">Check-in is self-reported. Anyone with the guest link can share it.</p>
            <fieldset disabled={action.busy}>
              <label>Display name<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
              {preview.entryCodeRequired && <label>Entry code
                <input required type="text" inputMode="numeric" autoComplete="off" maxLength={6}
                  pattern="[0-9]{6}" value={code} onChange={(e) => setCode(e.target.value)} />
              </label>}
              <label className="check"><input type="checkbox" required checked={adult} onChange={(e) => setAdult(e.target.checked)} />I am 18 or older.</label>
              <p className="muted" id="check-in-policy">{preview.policyNotice ??
                'Catalyst stores your display name, check-in time, and consent for this event. The organizer sees the number of check-ins. Your availability stays closed.'}
                {hosted && <><br />Notice version {preview.policyVersion}</>}
              </p>
              <label className="check"><input type="checkbox" required aria-describedby="check-in-policy"
                checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                {hosted ? 'I accept the check-in notice.' : 'I accept the local demo policy.'}
              </label>
            </fieldset>
            <button disabled={action.busy}>Join and check in</button>
          </form>
        ) : !loading && (
          <div className="subsection">
            {preview ? <p>Check-in is closed. Check again when the organizer opens it.</p>
              : <p>Ask the organizer for the current guest link.</p>}
            <button type="button" className="secondary" disabled={action.busy} onClick={() => void action.run(load)}>Check again</button>
          </div>
        )}
        {status?.guestCsrf && <>
          <div className="panel companion-card" id="guest-activities" tabIndex={-1}>
            <PostActivity key={'post-activity:' + eventId} eventId={eventId} csrf={status.guestCsrf} />
          </div>
          <div className="panel companion-card" id="guest-safety" tabIndex={-1}>
            <GuestSafety key={eventId} eventId={eventId} csrf={status.guestCsrf} />
          </div>
          <div className="companion-dock">
            {primaryOfferAction && <button type="button" className="companion-primary" disabled={action.busy}
              onClick={() => respond(primaryOfferAction.action)}>{primaryOfferAction.label}</button>}
            <nav className="companion-nav" aria-label="Guest sections">
              {hubSections.map(({ label, target }) => (
                <button key={label} type="button" className="quiet" onClick={() => document.getElementById(target)?.focus()}>
                  {label}
                </button>
              ))}
            </nav>
          </div>
        </>}
      </section>
    </DemoLayout>
  );
}
