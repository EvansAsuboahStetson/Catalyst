import { useEffect, useRef, type ReactNode } from 'react';
import { api, stateLabels, useAction, type EventState } from './demo-api.js';

export function DemoLayout({ children, actions, narrow = false, staging = false }: {
  children: ReactNode; actions?: ReactNode; narrow?: boolean; staging?: boolean;
}) {
  return (
    <div className="demo">
      <header className="site-header">
        <div className="site-header-inner">
          <a className="brand" href="/" aria-label="Catalyst home">Catalyst</a>
          {(actions || staging) && <div className="header-actions">
            {actions}
            {staging && <StagingSignOut />}
          </div>}
        </div>
      </header>
      <main className={'demo-main' + (narrow ? ' narrow' : '')}>{children}</main>
    </div>
  );
}

export function StagingSignOut() {
  const action = useAction();
  async function signOut() {
    const { csrf } = await api<{ csrf: string }>('/staging/tester-session');
    await api('/staging/tester-session/logout', { method: 'POST', body: {}, csrf });
    location.assign('/');
  }
  return <>
    <button className="quiet" type="button" disabled={action.busy} onClick={() => void action.run(signOut)}>
      Sign out of staging
    </button>
    <ErrorNotice message={action.error} />
  </>;
}

export function ErrorNotice({ message }: { message: string }) {
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) target.current?.focus();
  }, [message]);
  if (!message) return null;
  return <div className="notice error" role="alert" tabIndex={-1} ref={target}>{message}</div>;
}

export function StateLabel({ state, checkInClosed = false }: { state: EventState; checkInClosed?: boolean }) {
  const closed = checkInClosed && (state === 'LIVE' || state === 'PAUSED');
  return <span className={'state state-' + (closed ? 'closed' : state.toLowerCase())}>
    {closed ? 'Check-in closed' : stateLabels[state]}
  </span>;
}
