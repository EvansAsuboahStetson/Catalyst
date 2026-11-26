import { useEffect, useRef, type ReactNode } from 'react';
import { stateLabels, type EventState } from './demo-api.js';

export function DemoLayout({ children, actions, narrow = false }: {
  children: ReactNode; actions?: ReactNode; narrow?: boolean;
}) {
  return (
    <div className="demo">
      <header className="site-header">
        <div className="site-header-inner">
          <a className="brand" href="/" aria-label="Catalyst home">Catalyst</a>
          {actions && <div className="header-actions">{actions}</div>}
        </div>
      </header>
      <main className={'demo-main' + (narrow ? ' narrow' : '')}>{children}</main>
    </div>
  );
}

export function ErrorNotice({ message }: { message: string }) {
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) target.current?.focus();
  }, [message]);
  if (!message) return null;
  return <div className="notice error" role="alert" tabIndex={-1} ref={target}>{message}</div>;
}

export function StateLabel({ state }: { state: EventState }) {
  return <span className={'state state-' + state.toLowerCase()}>{stateLabels[state]}</span>;
}
