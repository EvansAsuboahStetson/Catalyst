import assert from 'node:assert/strict';
import { test } from 'vitest';
import { applyWindowAction, effectiveWindow } from '../../apps/api/src/check-in/social-window.js';

test('AC-005-01/02 uses the server deadline, preserves pauses, and versions reopening', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const end = new Date('2026-11-28T13:00:00Z');
  const closed = { state: 'CLOSED' as const, expiresAt: null, revision: 0 };
  const open = applyWindowAction(closed, 'open', 15, now, end);
  assert.equal(open.expiresAt?.toISOString(), '2026-11-28T12:15:00.000Z');
  assert.equal(effectiveWindow(open, open.expiresAt!, end).state, 'EXPIRED');
  const extended = applyWindowAction(open, 'extend', 30, now, end);
  assert.equal(extended.expiresAt?.toISOString(), '2026-11-28T12:45:00.000Z');
  const paused = applyWindowAction(extended, 'pause', undefined, now, end);
  assert.equal(paused.state, 'PAUSED');
  const reopened = applyWindowAction(paused, 'open', 30, now, end);
  assert.equal(reopened.revision, 4);
  assert.throws(() => applyWindowAction(closed, 'open', 10, now, end), /15 or 30/);
  assert.throws(() => applyWindowAction(open, 'extend', 15, open.expiresAt!, end), /unavailable/);
  assert.equal(applyWindowAction(reopened, 'close', undefined, now, end).state, 'CLOSED');
});
