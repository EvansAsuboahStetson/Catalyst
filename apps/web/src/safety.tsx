import { useState, type FormEvent } from 'react';
import { api, useAction, useMutation } from './demo-api.js';
import { ErrorNotice } from './demo-layout.js';

type Person = { id: string; displayName: string; blocked: boolean; canBlock: boolean };
type Report = {
  id: string; category: string; description: string | null;
  reporterName: string; subjectName: string | null; subjectId: string | null; subjectState: string | null;
};

export function GuestSafety({ eventId, csrf }: { eventId: string; csrf: string }) {
  const path = '/events/' + eventId + '/safety';
  const [people, setPeople] = useState<Person[]>();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('conduct');
  const [description, setDescription] = useState('');
  const [sent, setSent] = useState(false);
  const action = useAction();
  const mutate = useMutation();

  async function load() {
    const result = await api<{ people: Person[] }>(path);
    setPeople(result.people);
  }

  function block(person: Person) {
    if (!person.blocked && !window.confirm('Block ' + person.displayName + ' for this event? Any unfinished activity you share will close.')) return;
    void action.run(async () => {
      await mutate(path + '/blocks/' + person.id, { method: person.blocked ? 'DELETE' : 'PUT', csrf, body: person.blocked ? undefined : {} });
      await load();
    });
  }

  function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(async () => {
      await mutate(path + '/reports', {
        method: 'POST', csrf, body: { subjectId: subject || null, category, description: description.trim() || null },
      });
      setDescription('');
      setSent(true);
    });
  }

  const blockTargets = people?.filter((person) => person.canBlock) ?? [];

  return <section className="subsection" aria-label="Guest safety">
    <h2>Safety</h2>
    <ErrorNotice message={action.error} />
    {!people ? <button type="button" className="secondary" disabled={action.busy} onClick={() => void action.run(load)}>
      Report a concern or manage blocks
    </button> : <>
      <button type="button" className="quiet" disabled={action.busy} onClick={() => void action.run(load)}>Refresh guest list</button>
      {blockTargets.length > 0 && <ul>{blockTargets.map((person) => <li key={person.id}>
        {person.displayName}{' '}
        <button type="button" className="quiet" disabled={action.busy} onClick={() => block(person)}>
          {person.blocked ? 'Unblock' : 'Block'}
        </button>
      </li>)}</ul>}
      <form onSubmit={report}>
        <label>Who is the report about?
          <select value={subject} onChange={(event) => { setSubject(event.target.value); setSent(false); }}>
            <option value="">The event</option>
            {people.map((person) => <option value={person.id} key={person.id}>{person.displayName}</option>)}
          </select>
        </label>
        <label>Category
          <select value={category} onChange={(event) => { setCategory(event.target.value); setSent(false); }}>
            <option value="conduct">Conduct</option>
            <option value="accessibility">Accessibility</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>What happened? (optional)
          <textarea maxLength={500} value={description} onChange={(event) => { setDescription(event.target.value); setSent(false); }} />
        </label>
        <button type="submit" className="secondary" disabled={action.busy || sent}>Send report</button>
        {sent && <p role="status">Report sent.</p>}
      </form>
    </>}
  </section>;
}

export function OrganizerSafety({ eventId, canRevoke, onRevoke }: {
  eventId: string; canRevoke: boolean; onRevoke: (id: string) => void;
}) {
  const [reports, setReports] = useState<Report[]>();
  const [next, setNext] = useState<string | null>(null);
  const action = useAction();

  function load(before: string | null = null) {
    void action.run(async () => {
      const path = '/events/' + eventId + '/safety/reports';
      const result = await api<{ reports: Report[]; next: string | null }>(before ? path + '?before=' + before : path);
      setReports((current) => before ? [...(current ?? []), ...result.reports] : result.reports);
      setNext(result.next);
    });
  }
  return <section className="subsection" aria-label="Safety reports">
    <h2>Safety reports</h2>
    <ErrorNotice message={action.error} />
    <button type="button" className="secondary" disabled={action.busy} onClick={() => load()}>
      {reports ? 'Refresh reports' : 'View reports'}
    </button>
    {reports?.length === 0 && <p>No reports.</p>}
    {reports && reports.length > 0 && <ul>{reports.map((report) => <li key={report.id}>
      <p><strong>{report.category}</strong> · {report.reporterName} reported {report.subjectName ?? 'the event'}</p>
      {report.description && <p>{report.description}</p>}
      {canRevoke && report.subjectId && report.subjectState === 'CHECKED_IN' &&
        <button type="button" className="secondary" onClick={() => {
          if (report.subjectId && window.confirm('Revoke check-in for ' + report.subjectName + '?')) onRevoke(report.subjectId);
        }}>Revoke check-in</button>}
    </li>)}</ul>}
    {next && <button type="button" className="secondary" disabled={action.busy} onClick={() => load(next)}>Older reports</button>}
  </section>;
}
