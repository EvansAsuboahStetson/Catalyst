import { useRef, useState } from 'react';

export type Session = { displayName: string; csrf: string; serverNow: string; minimumActivityGroupSize?: number | null };
export type Organization = { id: string; name: string; role: 'owner' | 'staff' };
export type EventState = 'DRAFT' | 'PUBLISHED' | 'LIVE' | 'PAUSED' | 'ENDED' | 'CANCELLED';
export type EventSchedule = {
  id: string; title: string; category: string; timeZone: string; startsAt: string; endsAt: string; state: EventState;
};
export type EventSummary = EventSchedule & { organizationId: string; capacity: number; checkedInCount: number; revision: number; serverNow: string };
export type Zone = { name: string; directions: string; accessibility: string; capacity: number; approved: boolean };
export type ActivityZone = Zone & {
  accessibleRouteConfirmed?: boolean;
  wholeEvent?: boolean;
  meetingPoint?: boolean; travelTime?: string | null; stepFree?: string | null;
  id: string; startsAt: string; endsAt: string; resources: string[]; closed: boolean;
};
export type ActivityOption = {
  code: string; version: number; name: string; accessibility: string; durationMinutes: number;
  groupMin: number; groupMax: number; requiredResources: string[]; enabled: boolean; suspended: boolean;
};
export function minimumGroupSize(activities: readonly ActivityOption[] | undefined, fallback: number | null = null) {
  return activities?.length ? Math.min(...activities.map((activity) => activity.groupMin)) : fallback;
}

export type EventDetails = EventSummary & {
  activityZones: ActivityZone[]; activities: ActivityOption[];
  zone: Zone | null; activityEnabled: boolean; permissions: string[];
  readiness?: {
    meetingPointError: string | null; activityError: string | null; areaError: string | null; areaNeedsDraftEdit?: boolean; areaNeedsAreaEdit?: boolean; matchingReady: boolean; matchingIssue?: string | null; matchingNeedsMeetingPoint?: boolean;
  };
  invitation: { id: string; expiresAt: string; hasEntryCode: boolean } | null; link?: string;
};
export type DraftValues = {
  title: string; category: string; timeZone: string; startsAt: string; endsAt: string; capacity: number;
  zone: Zone | null; activityEnabled: boolean; useMeetingPoint?: boolean; meetingPointSeatingConfirmed?: boolean;
};
export type Preview = {
  event: EventSchedule; checkInOpen: boolean; entryCodeRequired: boolean;
  policyVersion: string; policyNotice?: string; csrf?: string;
};
export type GuestOffer = {
  id: string; revision: number; state: 'OFFERED' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED' | 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
  deadline: string; accepted: boolean; activity: string; zone: string | null; directions: string | null;
  arrivalDeadline: string | null; finishDeadline: string | null; groupCode: string | null;
  arrived: boolean; done: boolean; prompt: string | null;
};

export type GuestStatus = {
  offer?: GuestOffer | null;
  event: EventSchedule; attendance: { id: string; displayName: string; checkedInAt: string };
  expiresAt: string; availabilityOpen: boolean;
  socialWindow?: { state: 'OPEN' | 'PAUSED' | 'CLOSED' | 'EXPIRED'; expiresAt: string | null; remainingMs: number | null; revision: number; version: number };
  guestCsrf?: string;
  serverNow?: string;
  crewEnabled?: boolean;
  crew?: {
    code: string | null; memberCount: number; capacity: number; locked: boolean; needsReconsent: boolean;
    membershipId: string; membershipRevision: number; consentRevision: number;
    consented: boolean; available: boolean; availableUntil: string | null;
  } | null;
};

export const stateLabels: Record<EventState, string> = {
  DRAFT: 'Draft', PUBLISHED: 'Published', LIVE: 'Live', PAUSED: 'Paused', ENDED: 'Ended', CANCELLED: 'Cancelled',
};

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

type WriteOptions = {
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; csrf?: string; key?: string; revision?: number;
};

export async function api<T>(path: string, write?: WriteOptions, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (write) {
    headers['X-Catalyst-Request'] = 'app';
    if (write.body !== undefined) headers['Content-Type'] = 'application/json';
    if (write.csrf) headers['X-CSRF-Token'] = write.csrf;
    if (write.key) headers['Idempotency-Key'] = write.key;
    if (write.revision !== undefined) headers['If-Match'] = String(write.revision);
  }
  const response = await fetch('/v1' + path, {
    method: write?.method, headers, cache: 'no-store', signal, body: JSON.stringify(write?.body),
  });
  if (response.status === 204) return undefined as T;
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiError(response.status, payload?.code ?? '', payload?.message ?? 'Catalyst could not complete the request.');
  }
  return await response.json() as T;
}

export function useMutation() {
  const retry = useRef<{ signature: string; key: string } | null>(null);
  return async function mutate<T>(path: string, write: WriteOptions): Promise<T> {
    const signature = JSON.stringify([path, write.method, write.body, write.revision]);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    try {
      const result = await api<T>(path, { ...write, key: retry.current.key });
      retry.current = null;
      return result;
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) retry.current = null;
      throw error;
    }
  };
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Catalyst could not complete the request. Try again.';
}

export function useAction(onError?: (error: unknown) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  async function run(action: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
      onError?.(failure);
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

export function displayDate(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(new Date(value));
}

export function displaySchedule(event: EventSchedule): string {
  return displayDate(event.startsAt, event.timeZone) + ' to ' + displayDate(event.endsAt, event.timeZone);
}
