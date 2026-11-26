import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io, type Socket } from 'socket.io-client';
import { StagingSignOut } from './demo-layout.js';
import { GuestPage } from './guest.js';
import { OrganizerPage } from './organizer.js';
import './style.css';

type ClientConfig = { socketPath: '/socket.io'; demoEnabled: boolean; hostedCheckInEnabled: boolean; staging: boolean };

function FoundationPage({ config }: { config: ClientConfig }) {
  const [database, setDatabase] = useState('Checking');
  const [socketState, setSocketState] = useState('Connecting');

  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: 'no-store', signal: controller.signal } as const;

    function checkDatabase() {
      void fetch('/health/ready', options)
        .then((response) => setDatabase(response.ok ? 'Ready' : 'Unavailable'))
        .catch(() => {
          if (!controller.signal.aborted) setDatabase('Unavailable');
        });
    }
    checkDatabase();

    const socket: Socket = io({ path: config.socketPath });
    socket.on('connect', () => {
      setSocketState('Connected');
      checkDatabase();
    });
    socket.on('disconnect', () => setSocketState('Reconnecting'));
    socket.on('connect_error', () => setSocketState('Unavailable'));

    return () => {
      controller.abort();
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  return (
    <main className="foundation">
      <h1>Catalyst Foundation</h1>
      {config.demoEnabled && <section className="panel foundation-demo" aria-labelledby="demo-title">
        <h2 id="demo-title">Try an event locally</h2>
        <p>Create an event and check in as a guest on this computer.</p>
        <a className="button" href="/organizer">Organizer</a>
      </section>}
      {config.hostedCheckInEnabled && <div className="actions">
        <a className="button" href="/organizer">Organizer</a>
        {config.staging && <StagingSignOut />}
      </div>}
      <dl aria-live="polite">
        <div><dt>Database</dt><dd>{database}</dd></div>
        <div><dt>Socket</dt><dd>{socketState}</dd></div>
      </dl>
    </main>
  );
}

function CatalystApp() {
  const [config, setConfig] = useState<ClientConfig>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/runtime-config.json', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Runtime configuration unavailable');
        const config: Partial<ClientConfig> = await response.json();
        if (config.socketPath !== '/socket.io') throw new Error('Invalid socket path');
        setConfig({
          socketPath: config.socketPath, demoEnabled: config.demoEnabled === true,
          hostedCheckInEnabled: config.hostedCheckInEnabled === true, staging: config.staging === true,
        });
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  if (!config) return <main className="foundation"><p role="status">{failed ? 'Catalyst is unavailable. Reload to try again.' : 'Loading Catalyst…'}</p></main>;
  const hosted = config.hostedCheckInEnabled;
  if (guestId) return <GuestPage eventId={guestId} hosted={hosted} staging={config.staging} />;
  if (path === '/organizer') return <OrganizerPage hosted={hosted} staging={config.staging} />;
  return <FoundationPage config={config} />;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
const path = location.pathname.replace(/\/$/, '');
const guestId = /^\/join\/([0-9a-f-]{36})$/.exec(path)?.[1];
createRoot(root).render(<CatalystApp />);
