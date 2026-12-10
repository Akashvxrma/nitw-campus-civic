const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const dayIndex = name => DAYS.indexOf(name.slice(0, 2));

function expandDays(spec) {
  const out = new Set();
  for (const part of spec.split(',')) {
    const range = part.trim().split('-').map(s => s.trim());
    const from = dayIndex(range[0]);
    if (from < 0) continue;
    const to = range.length > 1 ? dayIndex(range[1]) : from;
    if (to < 0) continue;
    for (let i = from; ; i = (i + 1) % 7) {
      out.add(i);
      if (i === to) break;
    }
  }
  return out;
}

const toMinutes = t => {
  const [h, m] = t.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};

export function parseHours(spec) {
  if (!spec) return null;
  const text = String(spec).trim();
  if (/^closed$/i.test(text)) return [];
  if (/^24\/7$/.test(text)) return [{ days: new Set([0, 1, 2, 3, 4, 5, 6]), from: 0, to: 1440 }];

  const rules = [];
  for (const chunk of text.split(';')) {
    const groups = chunk.split(/,(?=\s*[A-Z][a-z])/);
    for (const group of groups) {
      const m = group.trim().match(
        /^([A-Za-z,\s-]+?)\s+(\d{1,2}:\d{2})\s*(?:-|–|to)\s*(\d{1,2}:\d{2})$/);
      if (!m) continue;
      const days = expandDays(m[1]);
      const from = toMinutes(m[2]);
      const to = toMinutes(m[3]);
      if (!days.size || from === null || to === null) continue;
      rules.push({ days, from, to });
    }
  }
  return rules.length ? rules : null;
}

const hhmm = mins => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

// Hours are posted in campus time, so they are read in campus time: a visitor
// abroad would otherwise see the canteen shut in the middle of lunch.
const CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const WEEKDAY = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function campusClock(now = new Date()) {
  const part = Object.fromEntries(CLOCK.formatToParts(now).map(p => [p.type, p.value]));
  return { day: WEEKDAY[part.weekday], minute: Number(part.hour) * 60 + Number(part.minute) };
}

export function status(spec, now = new Date()) {
  const rules = parseHours(spec);
  if (rules === null) return null;

  const { day, minute } = campusClock(now);

  for (const rule of rules) {
    const late = rule.to <= rule.from;
    // today's window, which for a late one runs on past midnight
    if (rule.days.has(day) && minute >= rule.from && (late || minute < rule.to)) {
      return { open: true, until: hhmm(rule.to), allDay: rule.from === 0 && rule.to === 1440 };
    }
    // the tail of last night's late window
    if (late && rule.days.has((day + 6) % 7) && minute < rule.to) {
      return { open: true, until: hhmm(rule.to) };
    }
  }

  let best = null;
  for (let ahead = 0; ahead < 8 && !best; ahead++) {
    const d = (day + ahead) % 7;
    for (const rule of rules) {
      if (!rule.days.has(d)) continue;
      if (ahead === 0 && rule.from <= minute) continue;
      if (!best || rule.from < best) best = rule.from;
    }
  }
  return { open: false, opens: best === null ? null : hhmm(best) };
}

export function describe(spec, now = new Date()) {
  const s = status(spec, now);
  if (!s) return null;
  if (s.open) return s.allDay ? 'Open 24 hours' : `Open · closes ${s.until}`;
  return s.opens ? `Closed · opens ${s.opens}` : 'Closed';
}
