import { test } from 'node:test';
import assert from 'node:assert/strict';
import { award, dayWindow, daySessions, dateKey, durationMs, goalProgress, monthDays, timeInWindow } from '../public/domain.js';
import { sampleData } from '../public/seed.js';
import { timeGap } from '../public/study.js';

test('Timer and Timelapse carry milliseconds to the next complete minute', () => {
  const first = award(40_000,0);
  assert.deepEqual(first,{points:0,remainderMs:40_000});
  assert.deepEqual(award(20_000,first.remainderMs),{points:1,remainderMs:0});
  assert.deepEqual(award(154_980,59_500),{points:3,remainderMs:34_480});
});

test('local midnight and Monday boundaries split exact active intervals', () => {
  const [sunday, monday] = dayWindow('2026-12-20');
  const session = {start:monday-30_000, intervals:[[monday-30_000,monday+30_000],[monday+90_000,monday+120_000]]};
  assert.equal(dateKey(new Date(monday)), '2026-12-21');
  assert.equal(durationMs(session.intervals),90_000);
  assert.equal(timeInWindow(session,[sunday,monday]),30_000);
  assert.equal(timeInWindow(session,dayWindow('2026-12-21','weekly')),60_000);
  assert.equal(daySessions([session],'2026-12-20').length,1);
  assert.equal(daySessions([session],'2026-12-21').length,1);
  assert.equal(daySessions([session],'2026-12-22').length,0);
  assert.deepEqual(monthDays('2026-12-17').slice(0,3),[null,'2026-12-01','2026-12-02']);
});

test('DST transition uses local midnight rather than assuming a 24-hour day', () => {
  const prior = process.env.TZ;
  try {
    process.env.TZ = 'America/New_York';
    const range = dayWindow('2026-03-08');
    assert.equal(range[1] - range[0],23*60*60*1000);
    const fall = dayWindow('2026-11-01');
    assert.equal(fall[1] - fall[0],25*60*60*1000);
  } finally {
    if (prior == null) delete process.env.TZ;
    else process.env.TZ = prior;
  }
});

test('Sam fixture reaches the brief’s three goal values after 25 Math minutes', () => {
  const sample = sampleData(new Date(2026,11,17,16));
  const sam = sample.sessions.filter(s => s.studentId === 'sam');
  const goals = sample.goals.filter(g => g.studentId === 'sam');
  const today = '2026-12-17';
  assert.deepEqual(goals.map(g => goalProgress(g,sam,today)),[20,155,15]);
  const [start] = dayWindow(today);
  sam.push({subject:'Math',mode:'timelapse',intervals:[[start,start+25*60_000]]});
  assert.deepEqual(goals.map(g => goalProgress(g,sam,today)),[45,180,40]);
});

test('a 15-second gap is interrupted on either clock', () => {
  const prior = {mono:5000, wall:85_000};
  assert.equal(timeGap(prior,{mono:19_999,wall:99_999},15_000),false);
  assert.equal(timeGap(prior,{mono:5500,wall:100_000},15_000),true);
  assert.equal(timeGap(prior,{mono:20_000,wall:85_050},15_000),true);
});
