import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io, type Socket } from 'socket.io-client';
import { GuestPage } from './guest.js';
import { OrganizerPage } from './organizer.js';
import './style.css';

function FoundationPage() {
  const [database, setDatabase] = useState('Checking');
  const [socketState, setSocketState] = useState('Connecting');
  const [demoEnabled, setDemoEnabled] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: 'no-store', signal: controller.signal } as const;
    let socket: Socket | undefined;

    function checkDatabase() {
      void fetch('/health/ready', options)
        .then((response) => setDatabase(response.ok ? 'Ready' : 'Unavailable'))
        .catch(() => {
          if (!controller.signal.aborted) setDatabase('Unavailable');
        });
    }
    checkDatabase();

    void fetch('/runtime-config.json', options)
      .then(async (response) => {
        if (!response.ok) throw new Error('Runtime configuration unavailable');
        const config: { socketPath?: unknown; demoEnabled?: unknown } = await response.json();
        if (controller.signal.aborted) return;
        if (config.socketPath !== '/socket.io') throw new Error('Invalid socket path');
        setDemoEnabled(config.demoEnabled === true);
        socket = io({ path: config.socketPath });
        socket.on('connect', () => {
          setSocketState('Connected');
          checkDatabase();
        });
        socket.on('disconnect', () => setSocketState('Reconnecting'));
        socket.on('connect_error', () => setSocketState('Unavailable'));
      })
      .catch(() => {
        if (!controller.signal.aborted) setSocketState('Unavailable');
      });

    return () => {
      controller.abort();
      socket?.removeAllListeners();
      socket?.disconnect();
    };
  }, []);

  return (
    <main className="foundation">
      <h1>Catalyst Foundation</h1>
      {demoEnabled && <section className="panel foundation-demo" aria-labelledby="demo-title">
        <h2 id="demo-title">Try an event locally</h2>
        <p>Create an event and check in as a guest on this computer.</p>
        <a className="button" href="/organizer">Organizer</a>
      </section>}
      <dl aria-live="polite">
        <div><dt>Database</dt><dd>{database}</dd></div>
        <div><dt>Socket</dt><dd>{socketState}</dd></div>
      </dl>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
const path = location.pathname.replace(/\/$/, '');
const guestId = /^\/join\/([0-9a-f-]{36})$/.exec(path)?.[1];
createRoot(root).render(guestId ? <GuestPage eventId={guestId} /> : path === '/organizer' ? <OrganizerPage /> : <FoundationPage />);
