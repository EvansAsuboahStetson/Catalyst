const responseMs = 90_000;
const arrivalMs = 180_000;

interface Interval {
  startsAt: Date;
  endsAt: Date;
}

interface Reservation extends Interval {
  seats: number;
}

export function matchingInterval(
  now: Date,
  durationMinutes: number,
  cutoffs: readonly Date[],
): (Interval & { deadline: Date }) | null {
  const deadline = new Date(now.getTime() + responseMs);
  const endsAt = new Date(deadline.getTime() + arrivalMs + durationMinutes * 60_000);
  if (cutoffs.some((cutoff) => endsAt > cutoff)) return null;
  return { startsAt: now, deadline, endsAt };
}

export function hasCrewCapacity(
  interval: Interval,
  capacity: number,
  reservations: readonly Reservation[],
): boolean {
  const crewSeats = 2;
  if (capacity < crewSeats) return false;

  const changes = new Map<number, number>();
  for (const reservation of reservations) {
    const start = Math.max(+interval.startsAt, +reservation.startsAt);
    const end = Math.min(+interval.endsAt, +reservation.endsAt);
    if (start >= end) continue;
    changes.set(start, (changes.get(start) ?? 0) + reservation.seats);
    changes.set(end, (changes.get(end) ?? 0) - reservation.seats);
  }

  let occupied = crewSeats;
  for (const [, delta] of [...changes].sort(([left], [right]) => left - right)) {
    occupied += delta;
    if (occupied > capacity) return false;
  }
  return true;
}

export function activityArrivalDeadline(confirmedAt: Date, durationMinutes: number, reservationEndsAt: Date): Date {
  return new Date(Math.min(confirmedAt.getTime() + arrivalMs, reservationEndsAt.getTime() - durationMinutes * 60_000));
}

export function activityFinishDeadline(startedAt: Date, durationMinutes: number, reservationEndsAt: Date): Date {
  return new Date(Math.min(startedAt.getTime() + durationMinutes * 60_000, reservationEndsAt.getTime()));
}
