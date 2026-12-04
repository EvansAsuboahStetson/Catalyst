export function readStagingInvitation(
  storage: Pick<Storage, 'getItem'>,
  eventId: string,
): string | undefined {
  const key = 'catalyst:staging-invitation:' + eventId;
  try {
    const value = storage.getItem(key);
    return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function clearStagingInvitation(storage: Pick<Storage, 'removeItem'>, eventId: string): void {
  try {
    storage.removeItem('catalyst:staging-invitation:' + eventId);
  } catch {
    // Storage may be unavailable.
  }
}
