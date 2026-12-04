import { useState } from 'react';
import { api, useAction, useMutation } from './demo-api.js';
import { ErrorNotice } from './demo-layout.js';

type Activity = {
  id: string;
  name: string;
  feedback: boolean | null;
  peers: { id: string; displayName: string; chosen: boolean; mutual: boolean }[];
};

export function PostActivity({ eventId, csrf }: { eventId: string; csrf: string }) {
  const path = '/events/' + eventId + '/completed-activities';
  const [activities, setActivities] = useState<Activity[]>();
  const [notice, setNotice] = useState('');
  const action = useAction();
  const mutate = useMutation();

  async function refresh() {
    setActivities(undefined);
    setActivities((await api<{ activities: Activity[] }>(path)).activities);
  }

  function save(suffix: string, body: object, message: string) {
    void action.run(async () => {
      setNotice('');
      await mutate(path + suffix, { method: 'PUT', csrf, body });
      await refresh();
      setNotice(message);
    });
  }

  return <section className="subsection" aria-label="Completed activities">
    <h2>Completed activities</h2>
    <button type="button" className="secondary" disabled={action.busy} onClick={() => void action.run(refresh)}>
      {activities ? 'Refresh completed activities' : 'View completed activities'}
    </button>
    <ErrorNotice message={action.error} />
    {notice && <p role="status">{notice}</p>}
    {activities?.length === 0 && <p>No completed activities yet.</p>}
    {activities?.map((activity) => <section className="subsection" key={activity.id}>
      <h3>{activity.name}</h3>
      {activity.peers.length > 0 && <ul>
        {activity.peers.map((peer) => <li key={peer.id}>
          <strong>{peer.displayName}</strong>
          {peer.mutual && <p>You both chose to reconnect.</p>}
          <div className="actions">
            <button type="button" className="secondary" disabled={action.busy}
              onClick={() => save('/' + activity.id + '/peers/' + peer.id,
                { chosen: !peer.chosen }, peer.chosen ? 'Private choice withdrawn.' : 'Private choice saved.')}>
              {peer.chosen ? 'Withdraw reconnection choice' : 'Choose to reconnect'}
            </button>
          </div>
        </li>)}
      </ul>}
      {activity.feedback === null ? <fieldset>
        <legend>Would you do an activity like this again? (optional)</legend>
        <div className="actions">
          <button type="button" className="secondary" disabled={action.busy}
            onClick={() => save('/' + activity.id + '/feedback', { wouldRepeat: true }, 'Feedback saved.')}>Yes</button>
          <button type="button" className="secondary" disabled={action.busy}
            onClick={() => save('/' + activity.id + '/feedback', { wouldRepeat: false }, 'Feedback saved.')}>No</button>
        </div>
      </fieldset> : <p>Feedback submitted.</p>}
    </section>)}
  </section>;
}
