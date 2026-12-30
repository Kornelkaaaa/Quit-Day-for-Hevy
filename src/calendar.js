// One calendar entry for one planned visit. Works with Apple, Outlook and Google calendars; no account is linked.
const HOUR = 3_600_000;
const stamp = ms => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escape = t => String(t).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
// The format allows 75 bytes a line, and must not cut a character in half.
function fold(line) {
  const out = ['']; let size = 0;
  for (const ch of line) { const n = Buffer.byteLength(ch); if (size + n > 74) { out.push(' '); size = 1; } out[out.length - 1] += ch; size += n; }
  return out.join('\r\n');
}
// Minutes before the visit. A reminder whose moment has already passed is dropped, but there is always at least one.
export const REMINDERS = { hour: [60], three: [180], day: [1440], both: [60, 1440] };
export function alarms(v, now = Date.now()) {
  const ahead = (REMINDERS[v.remind] || REMINDERS.hour).filter(m => v.start - m * 60_000 > now);
  return ahead.length ? ahead : [v.start - HOUR > now ? 60 : 0];
}
const title = v => `Gym: ${v.gym}`;
const note = v => `${v.quitDay ? `Your limit is ${v.quitDay} day${v.quitDay === 1 ? '' : 's'} off. ` : ''}Even 20 minutes counts.`;
export function ics(v, now = Date.now()) {
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Quit Day//EN', 'BEGIN:VEVENT', `UID:${v.start}-${v.uid}@quit-day`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(v.start)}`, `DTEND:${stamp(v.start + HOUR)}`,
    `SUMMARY:${escape(title(v))}`, `LOCATION:${escape(v.address)}`, `DESCRIPTION:${escape(note(v))}`, ...alarms(v, now).flatMap(m => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(title(v))}`, `TRIGGER:-PT${m}M`, 'END:VALARM']), 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
}
export const googleLink = v => `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: title(v), dates: `${stamp(v.start)}/${stamp(v.start + HOUR)}`, location: v.address, details: note(v) })}`;
