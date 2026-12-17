export const subjects = ['Math', 'Reading', 'Writing', 'Science', 'Other'];

export const profiles = {
  sam: { id:'sam', name:'Sam', theme:'twilight', scenery:'twilight', child:'boy', pet:'fox', petName:'Fox' },
  mia: { id:'mia', name:'Mia', theme:'meadow', scenery:'flower-meadow', child:'girl', pet:'bunny', petName:'Bunny' }
};

export const demoAccounts = {
  parent: { name:'Demo Parent', username:'merit.parent', password:'MeritParent!', code:'PARENT-7M4K' },
  sam: { name:profiles.sam.name, username:'merit.sam', password:'MeritSam!', code:'SAM-2R9W' },
  mia: { name:profiles.mia.name, username:'merit.mia', password:'MeritMia!', code:'MIA-6T3N' }
};
export const accountFieldLimits = {name:40, username:40, password:128};

export const expiryMs = 7 * 24 * 60 * 60 * 1000;
export const frameGapMs = 15_000;

export function dateKey(date) {
  const digits = n => String(n).padStart(2, '0');
  return [date.getFullYear(), digits(date.getMonth() + 1), digits(date.getDate())].join('-');
}

export function asDate(day) {
  if (day instanceof Date) return new Date(day);
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

export function shiftDay(day, delta) {
  const date = asDate(day);
  date.setDate(date.getDate() + delta);
  return dateKey(date);
}

export function dayWindow(day, period = 'daily') {
  const start = asDate(day);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  if (period === 'weekly') {
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    end.setTime(start.getTime());
    end.setDate(end.getDate() + 7);
  } else {
    end.setDate(end.getDate() + 1);
  }
  return [start.getTime(), end.getTime()];
}

export function durationMs(intervals) {
  return intervals.reduce((total, [start, end]) => total + Math.max(0, end - start), 0);
}

export function timeInWindow(session, [from, to]) {
  return session.intervals.reduce((total, [start, end]) => total + Math.max(0, Math.min(end, to) - Math.max(start, from)), 0);
}

export function daySessions(sessions, day) {
  const window = dayWindow(day);
  return sessions.filter(session => timeInWindow(session, window) > 0 ||
    (session.start >= window[0] && session.start < window[1] && durationMs(session.intervals) === 0))
    .sort((a, b) => b.start - a.start);
}

export function minutes(ms) {
  return Math.floor(ms / 60_000);
}

export function goalProgress(goal, sessions, day) {
  const window = dayWindow(day, goal.period);
  return minutes(sessions.reduce((total, session) =>
    total + (!goal.subject || goal.subject === session.subject ? timeInWindow(session, window) : 0), 0));
}

export function activityLabel(subject) {
  return subjects.includes(subject) ? subject.toLowerCase() : subject || 'study';
}

export function goalLabel(goal) {
  const period = goal.period === 'daily' ? 'Daily' : 'Weekly';
  return period + ' ' + activityLabel(goal.subject);
}

export function award(activeMs, remainderMs) {
  const total = Math.floor(activeMs) + remainderMs;
  return { points: Math.floor(total / 60_000), remainderMs: total % 60_000 };
}

export function clockLabel(ms) {
  const seconds = Math.floor(ms / 1000);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

export function lengthLabel(ms) {
  const whole = minutes(ms);
  if (whole === 0) return Math.floor(ms / 1000) + ' sec';
  return whole + ' min';
}

export function monthDays(month) {
  const first = asDate(month);
  first.setDate(1);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return [...Array((first.getDay() + 6) % 7).fill(null), ...Array.from({length:days}, (_, i) => shiftDay(dateKey(first), i))];
}
