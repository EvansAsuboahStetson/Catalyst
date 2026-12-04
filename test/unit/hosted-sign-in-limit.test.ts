import { describe, expect, it } from 'vitest';
import { createSignInStartLimiter } from '../../apps/api/src/hosted/sign-in-limit.js';

describe('hosted sign-in start limits', () => {
  it('throttles a client independently and resets its budget after a minute', () => {
    const start = createSignInStartLimiter();
    const now = 1_000;
    const client = '192.0.2.10';
    for (let count = 0; count < 30; count++) {
      expect(start(client, now)).toBeUndefined();
    }
    expect(start(client, now + 59_500)).toBe(1);
    expect(start('192.0.2.11', now + 59_500)).toBeUndefined();
    expect(start(client, now + 60_000)).toBeUndefined();
  });

  it('caps accepted starts across clients and restores the shared budget on expiry', () => {
    const start = createSignInStartLimiter();
    const now = 1_000;
    for (let count = 0; count < 30; count++) {
      expect(start('192.0.2.10', now)).toBeUndefined();
    }
    expect(start('192.0.2.10', now)).toBe(60);
    for (let count = 0; count < 570; count++) {
      expect(start('2001:db8::' + count.toString(16), now)).toBeUndefined();
    }
    expect(start('192.0.2.11', now)).toBe(60);
    expect(start('192.0.2.11', now + 60_000)).toBeUndefined();
  });
});
