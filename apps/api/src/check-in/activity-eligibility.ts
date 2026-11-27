interface ActivityZone {
  approved: boolean;
  closed: boolean;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  resources: readonly string[];
}

interface EventActivity {
  enabled: boolean;
  suspended: boolean;
  durationMinutes: number;
  groupMin: number;
  requiredResources: readonly string[];
}

export function fitsActivity(
  event: { capacity: number; startsAt: Date; endsAt: Date },
  zone: ActivityZone,
  activity: EventActivity,
): boolean {
  const startsAt = Math.max(event.startsAt.getTime(), zone.startsAt.getTime());
  const endsAt = Math.min(event.endsAt.getTime(), zone.endsAt.getTime());
  return zone.approved && !zone.closed && activity.enabled && !activity.suspended
    && Math.min(event.capacity, zone.capacity) >= activity.groupMin
    && endsAt - startsAt >= activity.durationMinutes * 60_000
    && activity.requiredResources.every((resource) => zone.resources.includes(resource));
}
