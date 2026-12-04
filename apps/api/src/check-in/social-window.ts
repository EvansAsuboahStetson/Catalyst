import { conflict, invalid } from './http.js';

export type SocialWindow = {
  state: 'OPEN' | 'PAUSED' | 'CLOSED' | 'EXPIRED';
  expiresAt: Date | null;
  remainingMs: number | null;
  revision: number;
  version: number;
};

export function effectiveWindow(window: SocialWindow, now: Date, end: Date): SocialWindow {
  if ((window.state === 'OPEN' && now >= window.expiresAt!) ||
      ((window.state === 'OPEN' || window.state === 'PAUSED') && now >= end)) {
    return { ...window, state: 'EXPIRED', remainingMs: null };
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
    const allowed = action === 'extend' ? current.state === 'OPEN'
      : current.state === 'CLOSED' || current.state === 'EXPIRED';
    if (now >= end || !allowed) conflict('WINDOW_UNAVAILABLE', 'This Social Window action is unavailable.');
    const base = action === 'extend' ? current.expiresAt!.getTime() : now.getTime();
    const expiresAt = new Date(Math.min(end.getTime(), base + minutes * 60_000));
    if (action === 'extend' && expiresAt <= current.expiresAt!) {
      conflict('WINDOW_UNAVAILABLE', 'The Social Window already reaches the event end.');
    }
    const version = action === 'open' ? current.version + 1 : current.version;
    return { state: 'OPEN', expiresAt, remainingMs: null, revision, version };
  }
  if (minutes !== undefined) invalid('A duration is only used to open or extend a Social Window.');
  if (action === 'close') {
    if (current.state === 'CLOSED' || current.state === 'EXPIRED') return current;
    return { ...current, state: 'CLOSED', expiresAt: null, remainingMs: null, revision };
  }
  if (action === 'resume') {
    if (current.state !== 'PAUSED') conflict('WINDOW_UNAVAILABLE', 'Only a paused Social Window can be resumed.');
    const expiresAt = new Date(Math.min(end.getTime(), now.getTime() + current.remainingMs!));
    return { ...current, state: 'OPEN', expiresAt, remainingMs: null, revision };
  }
  if (action !== 'pause') invalid('Choose a Social Window action.');
  if (current.state !== 'OPEN') conflict('WINDOW_UNAVAILABLE', 'Only an open Social Window can be paused.');
  const remainingMs = Math.min(current.expiresAt!.getTime(), end.getTime()) - now.getTime();
  return { ...current, state: 'PAUSED', expiresAt: null, remainingMs, revision };
}
