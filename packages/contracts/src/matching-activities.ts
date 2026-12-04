export function supportsAutomaticMatching({ code, version }: { code: string; version: number }): boolean {
  return version === 1 && (code === 'conversation-starter' || code === 'table-trivia');
}
