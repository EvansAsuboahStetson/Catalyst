export function takeStagingInvitation(
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  eventId: string,
): string | undefined {
  const key = 'catalyst:staging-invitation:' + eventId;
  try {
    const value = storage.getItem(key);
    storage.removeItem(key);
    return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}
