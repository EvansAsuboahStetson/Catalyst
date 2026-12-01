import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, errorMessage } from './demo-api.js';
import { ErrorNotice } from './demo-layout.js';

type Summary = {
  joinSessions: number;
  uniqueCheckIns: number;
  revokedCheckIns: number;
  offered: number;
  confirmed: number;
  arrived: number;
  completed: number;
  feedbackResponses: number;
  feedbackYes: number;
  feedbackEligible: number;
};

const summaryRefreshIntervalMs = 5000;

export function EventAnalytics({ eventId, active }: { eventId: string; active: boolean }) {
  const [summary, setSummary] = useState<Summary>();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    try {
      setSummary(await api<Summary>('/events/' + eventId + '/analytics'));
      setError('');
    } catch (failure) {
      if (failure instanceof ApiError && [401, 404].includes(failure.status)) setSummary(undefined);
      setError(errorMessage(failure));
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (!active) return;
    function refreshWhenVisible() {
      if (!document.hidden) void refresh();
    }
    refreshWhenVisible();
    const timer = window.setInterval(refreshWhenVisible, summaryRefreshIntervalMs);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [active, refresh]);

  return <section className="subsection" aria-label="Event summary">
    <h2>Event summary</h2>
    <button type="button" className="secondary" disabled={refreshing}
      onClick={() => void refresh()}>Refresh summary</button>
    <ErrorNotice message={error} />
    {!summary && refreshing && <p role="status">Loading summary…</p>}
    {summary && <>
      <dl className="summary-metrics">
        <div><dt>Recorded join sessions</dt><dd>{summary.joinSessions}</dd></div>
        <div><dt>Unique check-ins</dt><dd>{summary.uniqueCheckIns}</dd></div>
        <div><dt>Revoked check-ins</dt><dd>{summary.revokedCheckIns}</dd></div>
        <div><dt>Activity offers</dt><dd>{summary.offered}</dd></div>
        <div><dt>Confirmed activities</dt><dd>{summary.confirmed}</dd></div>
        <div><dt>Activities started</dt><dd>{summary.arrived}</dd></div>
        <div><dt>Completed activities</dt><dd>{summary.completed}</dd></div>
      </dl>
      <details>
        <summary>Metric definitions</summary>
        <p>Unique check-ins count everyone who checked in, including revoked check-ins.</p>
        <p>Activities start when all required guests arrive. Expired join sessions without a check-in may drop out of the count.</p>
        <p>Each completed activity gives each participant one chance to respond.</p>
      </details>
      <h3>Activity feedback</h3>
      {summary.feedbackResponses === 0 && <p>No feedback yet.</p>}
      {(summary.feedbackResponses > 0 || summary.feedbackEligible > 0) && <dl className="summary-metrics">
        {summary.feedbackResponses > 0 && <div>
          <dt>Would do it again</dt><dd>{summary.feedbackYes} of {summary.feedbackResponses} responses</dd>
        </div>}
        {summary.feedbackEligible > 0 && <div>
          <dt>Feedback participation</dt><dd>{summary.feedbackResponses} of {summary.feedbackEligible} eligible</dd>
        </div>}
      </dl>}
    </>}
  </section>;
}
