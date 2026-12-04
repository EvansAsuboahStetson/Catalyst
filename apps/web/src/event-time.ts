function wallFormatter(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, calendar: 'iso8601', numberingSystem: 'latn', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

function wallTime(instant: Date, formatter: Intl.DateTimeFormat): string {
  const parts = Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
  const milliseconds = String(instant.getUTCMilliseconds()).padStart(3, '0');
  return parts.year + '-' + parts.month + '-' + parts.day + 'T'
    + parts.hour + ':' + parts.minute + ':' + parts.second + '.' + milliseconds;
}

export function eventTime(instant: string, timeZone: string) {
  const value = wallTime(new Date(instant), wallFormatter(timeZone));
  return value.endsWith(':00.000') ? value.slice(0, 16) : value.replace(/\.000$/, '');
}

function offsetLabel(instant: Date, timeZone: string) {
  const offset = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(instant).find((part) => part.type === 'timeZoneName')?.value;
  return offset === 'GMT' ? '+00:00' : offset?.slice(3) ?? '';
}

export function timeZoneOffset(time: string, timeZone: string): string {
  const calendarTime = eventTime(time, timeZone);
  try {
    utcInstant(calendarTime, timeZone);
    return '';
  } catch {
    return offsetLabel(new Date(time), timeZone);
  }
}

export class RepeatedLocalTime extends Error {}

export function repeatedLocalTime(value: string, timeZone: string) {
  try { utcInstant(value, timeZone); } catch (error) { return error instanceof RepeatedLocalTime; }
  return false;
}

export function utcInstant(value: string, timeZone: string, offset = ''): string {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/.exec(value);
  if (!match) throw new Error('Enter a valid event date and time.');
  const wall = match[1] + ':' + (match[2] ?? '00') + '.' + (match[3] ?? '').padEnd(3, '0');
  const calendar = new Date(wall + 'Z');
  if (Number.isNaN(calendar.getTime()) || calendar.toISOString() !== wall + 'Z' || value.startsWith('0000')) {
    throw new Error('Enter a valid event date and time.');
  }
  let formatter: Intl.DateTimeFormat;
  try {
    if (!/^[a-z]/i.test(timeZone)) throw new Error();
    formatter = wallFormatter(timeZone);
  } catch {
    throw new Error('Enter an IANA time zone, such as America/New_York or UTC.');
  }
  if (offset) {
    if (!/^[+-](?:0\d|1[0-3]):[0-5]\d$|^[+-]14:00$/.test(offset)) {
      throw new Error('Use an offset like -04:00 or +00:00.');
    }
    const instant = new Date(wall + offset);
    if (wallTime(instant, formatter) !== wall) throw new Error('That offset does not match this time in the selected time zone.');
    return instant.toISOString();
  }

  // Sample both sides of a nearby offset change, then retain exact round trips.
  const candidates = new Set<string>();
  for (const hours of [-48, -24, -12, 0, 12, 24, 48]) {
    const sample = new Date(calendar.getTime() + hours * 60 * 60_000);
    const shift = Date.parse(wallTime(sample, formatter) + 'Z') - sample.getTime();
    const instant = new Date(calendar.getTime() - shift);
    if (wallTime(instant, formatter) === wall) candidates.add(instant.toISOString());
  }
  if (!candidates.size) throw new Error('That time is skipped by a clock change. Choose another time.');
  if (candidates.size > 1) throw new RepeatedLocalTime('That time occurs twice. Choose its UTC offset.');
  return [...candidates][0]!;
}
