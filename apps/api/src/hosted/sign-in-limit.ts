const clientStartLimit = 30;
const totalStartLimit = 600;
const windowMilliseconds = 60_000;

export function createSignInStartLimiter() {
  const startsByClient = new Map<string, number>();
  let totalStarts = 0;
  let windowEnd = 0;

  return (client: string, now = performance.now()): number | undefined => {
    if (now >= windowEnd) {
      windowEnd = now + windowMilliseconds;
      totalStarts = 0;
      startsByClient.clear();
    }
    const clientStarts = startsByClient.get(client) ?? 0;
    if (clientStarts >= clientStartLimit || totalStarts >= totalStartLimit) {
      return Math.ceil((windowEnd - now) / 1000);
    }
    startsByClient.set(client, clientStarts + 1);
    totalStarts += 1;
  };
}
