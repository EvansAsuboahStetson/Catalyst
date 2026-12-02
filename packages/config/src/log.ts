export function logEvent(
  component: 'api' | 'worker' | 'migration' | 'demo-seed',
  event: string,
  outcome: 'ok' | 'error',
  context: {
    environment?: string; sourceCommit?: string; durationMs?: number; requestId?: string;
    failureKind?: string; databaseCode?: string; poolWaiting?: number; poolActive?: number;
  } = {},
): void {
  const record = JSON.stringify({
    timestamp: new Date().toISOString(),
    component,
    event,
    outcome,
    ...context,
  });
  (outcome === 'ok' ? console.log : console.error)(record);
}
