import { expect, it } from 'vitest';
import { eventTime, timeZoneOffset, utcInstant } from '../../apps/web/src/event-time.js';
import { checkInOpen, explicitInstant, type EventRow } from '../../apps/api/src/check-in/events.js';
import { guestCutoff } from '../../apps/api/src/check-in/guest.js';

it('converts IANA wall times to UTC and preserves precise existing times', () => {
  expect(utcInstant('2026-11-25T10:45', 'America/New_York')).toBe('2026-11-25T15:45:00.000Z');
  expect(utcInstant('2026-11-25T10:45:03.120', 'Asia/Kathmandu')).toBe('2026-11-25T05:00:03.120Z');
  expect(eventTime('2026-11-25T05:00:03.120Z', 'Asia/Kathmandu')).toBe('2026-11-25T10:45:03.120');
  expect(() => utcInstant('2026-11-25T10:45', 'America/Nowhere')).toThrow('IANA');
});

it('rejects a DST gap and requires a matching explicit offset for a DST fold', () => {
  const zone = 'America/New_York';
  expect(() => utcInstant('2026-03-08T02:30', zone)).toThrow('skipped');
  expect(() => utcInstant('2026-03-08T02:30', zone, '-05:00')).toThrow('does not match');
  expect(() => utcInstant('2026-11-01T01:30', zone)).toThrow('occurs twice');
  expect(utcInstant('2026-11-01T01:30', zone, '-04:00')).toBe('2026-11-01T05:30:00.000Z');
  expect(utcInstant('2026-11-01T01:30', zone, '-05:00')).toBe('2026-11-01T06:30:00.000Z');
  expect(timeZoneOffset('2026-11-01T06:30:00.000Z', zone)).toBe('-05:00');
});

it('validates explicit server timestamps and the inclusive-start, exclusive-end clock boundaries', () => {
  expect(explicitInstant('2026-11-25T12:30-05:00', 'Start')).toBe('2026-11-25T17:30:00.000Z');
  for (const input of ['2026-11-25T12:30', '2026-02-29T01:00Z', '2026-11-25T24:00Z']) {
    expect(() => explicitInstant(input, 'Start')).toThrow();
  }
  const starts_at = new Date('2026-11-25T10:00Z');
  const ends_at = new Date('2026-11-25T11:00Z');
  const event = { starts_at, ends_at, terminal_at: null, state: 'LIVE' } as EventRow;
  expect(checkInOpen(event, new Date(starts_at.getTime() - 1))).toBe(false);
  expect(checkInOpen(event, starts_at)).toBe(true);
  expect(checkInOpen(event, ends_at)).toBe(false);
  expect(checkInOpen({ ...event, state: 'PAUSED' }, starts_at)).toBe(false);
  expect(guestCutoff(event).toISOString()).toBe('2026-11-26T11:00:00.000Z');
  expect(guestCutoff({ ...event, terminal_at: starts_at }).toISOString()).toBe('2026-11-26T10:00:00.000Z');
});
