import { asDate, dateKey, dayWindow, shiftDay } from './domain.js';

export function sampleData(now = new Date()) {
  const today = dateKey(now);
  const monday = dateKey(new Date(dayWindow(today, 'weekly')[0]));
  const sessions = [];
  function add(id, studentId, day, hour, subject, duration, clipId = null) {
    const start = asDate(day).setHours(Math.floor(hour), (hour % 1) * 60);
    const end = start + duration * 60_000;
    sessions.push({id, studentId, subject, start, end, mode:clipId ? 'timelapse' : 'timer',
      intervals:[[start, end]], state:'finished', clipId, points:duration});
  }

  // Keep sample time within the current local date.
  const todayStart = dayWindow(today)[0];
  function addToday(id, studentId, subject, duration, offset, clipId = null) {
    const end = Math.max(todayStart + (duration + offset) * 60_000, now.getTime() - offset * 60_000);
    const start = end - duration * 60_000;
    sessions.push({id, studentId, subject, start, end, mode:clipId ? 'timelapse' : 'timer', intervals:[[start, end]],
      state:'finished', clipId, points:duration});
  }
  addToday('sam-reading-today', 'sam', 'Reading', 5, 20);
  addToday('sam-math-today', 'sam', 'Math', 15, 1, 'sample-sam');
  addToday('mia-reading-today', 'mia', 'Reading', 30, 1, 'sample-mia');

  if (today !== monday) {
    add('sam-reading-week', 'sam', shiftDay(today, -1), 14, 'Reading', 90);
    add('sam-science-week', 'sam', shiftDay(today, -1), 16, 'Science', 45);
    add('mia-math-week', 'mia', shiftDay(today, -1), 15, 'Math', 25);
  }
  for (const [index, [daysAgo, subject, total]] of [[7,'Reading',32],[8,'Science',46],[10,'Math',28],[12,'Reading',51],[14,'Math',44],[17,'Science',22]].entries()) {
    add('sam-history-' + index, 'sam', shiftDay(today, -daysAgo), 15.5, subject, total);
    add('mia-history-' + index, 'mia', shiftDay(today, -daysAgo), 14.25, subject, Math.max(12, total - 8));
  }

  const goals = [
    {id:'sam-daily', studentId:'sam', period:'daily', subject:'', target:60},
    {id:'sam-weekly', studentId:'sam', period:'weekly', subject:'', target:300},
    {id:'sam-math', studentId:'sam', period:'weekly', subject:'Math', target:90},
    {id:'mia-daily', studentId:'mia', period:'daily', subject:'', target:45},
    {id:'mia-weekly', studentId:'mia', period:'weekly', subject:'', target:180},
    {id:'mia-reading', studentId:'mia', period:'weekly', subject:'Reading', target:80}
  ];
  const clips = sessions.filter(session => session.clipId).map(session => ({
    id:session.clipId, studentId:session.studentId, end:session.end, sample:true
  }));
  return {sessions, goals, clips};
}
