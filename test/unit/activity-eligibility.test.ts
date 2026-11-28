import { expect, test } from 'vitest';
import { fitsActivity } from '../../packages/contracts/src/activity-eligibility.js';

const event = {
  startsAt: new Date('2026-11-27T20:00:00Z'),
  endsAt: new Date('2026-11-27T20:15:00Z'),
  capacity: 4,
};
const zone = {
  startsAt: new Date('2026-11-27T20:10:00Z'),
  endsAt: event.endsAt,
  capacity: 2,
  approved: true,
  closed: false,
  resources: ['table'],
};
const activity = {
  enabled: true,
  suspended: false,
  durationMinutes: 5,
  groupMin: 2,
  requiredResources: ['table'],
};

test('accepts a zone and activity at the exact duration and capacity boundaries', () => {
  expect(fitsActivity(event, zone, activity)).toBe(true);
});

test('requires a usable zone, enabled activity, resources, and enough event overlap', () => {
  expect(fitsActivity(event, { ...zone, approved: false }, activity)).toBe(false);
  expect(fitsActivity(event, { ...zone, closed: true }, activity)).toBe(false);
  expect(fitsActivity(event, zone, { ...activity, enabled: false })).toBe(false);
  expect(fitsActivity(event, zone, { ...activity, suspended: true })).toBe(false);
  expect(fitsActivity(event, { ...zone, resources: [] }, activity)).toBe(false);
  expect(fitsActivity({ ...event, capacity: 1 }, zone, activity)).toBe(false);
  expect(fitsActivity({ ...event, endsAt: new Date('2026-11-27T20:14:59Z') }, zone, activity)).toBe(false);
});
