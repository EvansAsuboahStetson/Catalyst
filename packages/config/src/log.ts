export function logEvent(
  component: 'api' | 'worker' | 'migration' | 'demo-seed',
  event: string,
  outcome: 'ok' | 'error',
  context: { environment?: string; sourceCommit?: string; durationMs?: number; requestId?: string;
    errorCategory?: string; databasePool?: { total: number; idle: number; waiting: number } } = {},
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
