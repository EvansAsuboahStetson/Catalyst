export function cookieValue(header: string | undefined, name: string): string | undefined {
  let value: string | undefined;
  for (const entry of (header ?? '').split(';')) {
    const pair = entry.trim();
    const delimiter = pair.indexOf('=');
    if ((delimiter < 0 ? pair : pair.slice(0, delimiter)) !== name) continue;
    if (value !== undefined || delimiter < 0) return;
    value = pair.slice(delimiter + 1);
  }
  return value;
}
