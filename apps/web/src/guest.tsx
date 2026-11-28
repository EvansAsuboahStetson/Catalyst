import { useEffect, useState, type FormEvent } from 'react';
import {
  api, ApiError, displaySchedule, useAction, useMutation, type GuestStatus, type Preview,
} from './demo-api.js';
import { DemoLayout, ErrorNotice, StateLabel } from './demo-layout.js';
import { clearStagingInvitation, readStagingInvitation } from './staging-invitation.js';

export function GuestPage({ eventId, hosted, staging }: { eventId: string; hosted: boolean; staging: boolean }) {
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<Preview>();
  const [status, setStatus] = useState<GuestStatus>();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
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

  async function load() {
    const active = await api<GuestStatus>(path + '/me').catch((error: unknown) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 404)) return undefined;
      throw error;
    });
    setStatus(active);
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
      setName('');
      setCode('');
    });
  }

  const event = status?.event ?? preview?.event;
  return (
    <DemoLayout narrow staging={staging}>
      <section className="panel guest-panel">
        {event && <StateLabel state={event.state} />}
        <h1>{event?.title ?? 'Guest check-in'}</h1>
        {event && <p className="muted schedule">{displaySchedule(event)}</p>}
        <ErrorNotice message={action.error} />
        {loading && <p role="status">Checking guest access…</p>}
        {status ? (
          <div className="notice success" role="status">
            <h2>Checked in</h2>
            <p>{status.attendance.displayName}, your check-in is recorded. Your availability stays closed.</p>
            {hosted && <p>Check-in reference <code>{status.attendance.id}</code></p>}
          </div>
        ) : preview?.checkInOpen && preview.csrf ? (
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
      </section>
    </DemoLayout>
  );
}
