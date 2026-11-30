import { describe, expect, it } from 'vitest';
import { matchingInterval, hasCrewCapacity, activityArrivalDeadline, activityFinishDeadline } from '../../apps/api/src/check-in/matching-timing.js';

const now = new Date('2026-11-28T15:00:00Z');
const after = (seconds: number) => new Date(now.getTime() + seconds * 1000);

describe('two-person crew offers', () => {
  it('budgets response, arrival, and activity through the earliest cutoff', () => {
    expect(matchingInterval(now, 5, [after(570), after(600)])).toEqual({
      startsAt: now, deadline: after(90), endsAt: after(570),
    });
    expect(matchingInterval(now, 5, [after(569), after(600)])).toBeNull();
    expect(matchingInterval(now, 10, [after(870), after(900)])?.endsAt).toEqual(after(870));
    expect(matchingInterval(now, 10, [after(869), after(900)])).toBeNull();
  });

  it('checks peak capacity across overlapping intervals for both crew members', () => {
    const interval = { startsAt: now, endsAt: after(570) };
    const reservations = [
      { startsAt: after(-10), endsAt: after(200), seats: 1 },
      { startsAt: after(200), endsAt: after(570), seats: 1 },
      { startsAt: after(570), endsAt: after(600), seats: 3 },
    ];
    expect(hasCrewCapacity(interval, 3, reservations)).toBe(true);
    expect(hasCrewCapacity(interval, 2, reservations)).toBe(false);
    expect(hasCrewCapacity(interval, 3, [
      ...reservations, { startsAt: after(199), endsAt: after(200), seats: 1 },
    ])).toBe(false);
  });
});

describe('Spec 007 activity timing', () => {
  it('starts the arrival allowance at confirmation and reserves the full activity duration', () => {
    expect(activityArrivalDeadline(now, 5, after(600))).toEqual(after(180));
    expect(activityArrivalDeadline(now, 5, after(390))).toEqual(after(90));
    expect(activityArrivalDeadline(now, 5, after(300))).toEqual(now);
  });

  it('bounds the finish deadline by the reservation cutoff', () => {
    expect(activityFinishDeadline(now, 5, after(480))).toEqual(after(300));
    expect(activityFinishDeadline(now, 5, after(280))).toEqual(after(280));
  });
});
