import { useState } from 'react';
import { api, useAction } from './demo-api.js';
import { ErrorNotice } from './demo-layout.js';

type Summary = {
  joinSessions: number;
  uniqueCheckIns: number;
  offered: number;
  confirmed: number;
  arrived: number;
  completed: number;
  feedbackResponses: number;
  feedbackYes: number;
  feedbackEligible: number;
};

export function EventAnalytics({ eventId }: { eventId: string }) {
  const [summary, setSummary] = useState<Summary>();
  const action = useAction();

  return <section className="subsection" aria-label="Event summary">
    <h2>Event summary</h2>
    <button type="button" className="secondary" disabled={action.busy} onClick={() => void action.run(async () => {
      setSummary(undefined);
      setSummary(await api<Summary>('/events/' + eventId + '/analytics'));
    })}>{summary ? 'Refresh summary' : 'View summary'}</button>
    <ErrorNotice message={action.error} />
    {summary && <>
      <dl>
        <dt>Recorded join sessions</dt><dd>{summary.joinSessions}</dd>
        <dt>Unique check-ins</dt><dd>{summary.uniqueCheckIns}</dd>
        <dt>Activity offers</dt><dd>{summary.offered}</dd>
        <dt>Confirmed activities</dt><dd>{summary.confirmed}</dd>
        <dt>Activities with all required guests arrived</dt><dd>{summary.arrived}</dd>
        <dt>Completed activities</dt><dd>{summary.completed}</dd>
      </dl>
      <p>Expired join sessions without a check-in may be removed from the count.</p>
      <h3>Activity feedback</h3>
      <p>{summary.feedbackYes} of {summary.feedbackResponses} responses said they would do an activity like this again.</p>
      <p>{summary.feedbackResponses} of {summary.feedbackEligible} eligible activity participations received feedback.</p>
    </>}
  </section>;
}
