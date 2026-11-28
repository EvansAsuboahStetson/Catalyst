import { conflict, invalid } from './http.js';

export type SocialWindow = {
  state: 'OPEN' | 'PAUSED' | 'CLOSED' | 'EXPIRED';
  expiresAt: Date | null;
  revision: number;
};

export function effectiveWindow(window: SocialWindow, now: Date, end: Date): SocialWindow {
  if (window.state === 'OPEN' && (now >= end || (window.expiresAt && now >= window.expiresAt))) {
    return { ...window, state: 'EXPIRED' };
  }
  return window;
}

export function applyWindowAction(
  window: SocialWindow, action: unknown, minutes: unknown, now: Date, end: Date,
): SocialWindow {
  const current = effectiveWindow(window, now, end);
  const revision = current.revision + 1;
  if (action === 'open' || action === 'extend') {
    if (minutes !== 15 && minutes !== 30) invalid('Choose 15 or 30 minutes.');
    if (now >= end || (action === 'extend') !== (current.state === 'OPEN')) {
      conflict('WINDOW_UNAVAILABLE', 'This Social Window action is unavailable.');
    }
    const base = action === 'extend' ? current.expiresAt!.getTime() : now.getTime();
    const expiresAt = new Date(Math.min(end.getTime(), base + minutes * 60_000));
    if (action === 'extend' && expiresAt <= current.expiresAt!) {
      conflict('WINDOW_UNAVAILABLE', 'The Social Window already reaches the event end.');
    }
    return { state: 'OPEN', expiresAt, revision };
  }
  if (minutes !== undefined) invalid('A duration is only used to open or extend a Social Window.');
  if (action === 'close') return { state: 'CLOSED', expiresAt: null, revision };
  if (action !== 'pause') invalid('Choose a Social Window action.');
  if (current.state !== 'OPEN') conflict('WINDOW_UNAVAILABLE', 'Only an open Social Window can be paused.');
  return { state: 'PAUSED', expiresAt: null, revision };
}
