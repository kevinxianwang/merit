import { asDate, clockLabel, dateKey, daySessions, dayWindow, durationMs, goalLabel, goalProgress,
  lengthLabel, minutes, monthDays, profiles, subjects, timeInWindow } from './domain.js';

const paths = {
  play:'<path d="M7 3.8v16.4L21 12z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M9 5v14M15 5v14" stroke-width="3"/>',
  camera:'<path d="M7 6l2-2h6l2 2h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  left:'<path d="m15 18-6-6 6-6"/>',
  right:'<path d="m9 18 6-6-6-6"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  minus:'<path d="M5 12h14"/>',
  check:'<path d="m5 12 4 4 10-10"/>',
  book:'<path d="M12 7c-3-3-7-3-10-2v14c3-1 7-1 10 2 3-3 7-3 10-2V5c-3-1-7-1-10 2zm0 0v14"/>',
  math:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M7 7h10M8 11h1m3 0h1m3 0h1M8 15h1m3 0h1m3 0h1M8 18h1m3 0h1m3 0h1"/>',
  pencil:'<path d="m4 16 12-12a2 2 0 0 1 3 3L7 19l-4 1zM14 6l4 4"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1m3 0h1"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  monitor:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>'
};
const subjectIcon = subject => subject === 'Math' ? 'math' : subject === 'Reading' ? 'book' : 'pencil';
export const icon = (name, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ''}</svg>`;
export const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const longDate = new Intl.DateTimeFormat('en-US',{weekday:'long',month:'short',day:'numeric'});
const longDay = new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
const monthText = new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric'});
const timeText = new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit'});
const integer = new Intl.NumberFormat('en-US');
const chevron = `<span class="select-chevron">${icon('down',18)}</span>`;
const img = (file, cls = '') => `<img class="${cls}" src="/assets/${file}.webp" alt="">`;

export function header(role, view, recording) {
  const nav = role === 'parent' ? [['dashboard','Dashboard'],['goals','Goals']] :
    [['home','Home'],['study','Study'],['sessions','My Sessions']];
  return `<header class="topbar">
    <a class="brand" href="#${nav[0][0]}" data-view="${nav[0][0]}" aria-label="Merit ${nav[0][1]}"><img src="/assets/reverse.svg" alt="Merit"></a>
    <nav aria-label="${role === 'parent' ? 'Parent' : 'Student'} navigation">
      ${nav.map(([id,label]) => `<a data-view="${id}" href="#${id}" ${view === id ? 'aria-current="page"' : ''}>${label}${id === 'study' && recording ? '<span class="nav-recording" aria-label="Recording"></span>' : ''}</a>`).join('')}
    </nav>
    <div class="demo-tools">
      <label><span class="demo-label">Demo</span><span class="select-field"><select id="demo-role" aria-label="Demo role">
        ${[['sam','Sam'],['mia','Mia'],['parent','Parent']].map(([value,label]) => `<option value="${value}" ${value === role ? 'selected' : ''}>${label}</option>`).join('')}
      </select>${chevron}</span></label>
      <button type="button" class="icon-button" data-info aria-label="About this demo" title="About this demo">${icon('info',19)}</button>
    </div>
  </header>`;
}

function amount(balance, compact = false) {
  return `<div class="points ${compact ? 'points-compact' : ''}">
    ${img('coin','coin')}<strong data-balance>${integer.format(balance)}</strong><span>points</span>
  </div>`;
}

function character(profile, cls = '') {
  return `<div class="characters ${cls}" aria-hidden="true">${img(profile.child,'child')}${img(profile.pet,'pet')}</div>`;
}

function studentLabel(goal) {
  if (goal.subject) return goal.subject + (goal.period === 'daily' ? ' today' : ' this week');
  return goal.period === 'daily' ? 'Today' : 'This week';
}

function progressBar(label, progress, target) {
  return `<div class="goal-bar" role="progressbar" aria-label="${safe(label)}" aria-valuemin="0" aria-valuemax="${target}"
    aria-valuenow="${Math.min(progress,target)}" aria-valuetext="${progress} of ${target} minutes"><span style="width:${Math.min(100,progress/target*100)}%"></span></div>`;
}

function progressLine(goal, sessions, today, student = false) {
  const label = student ? studentLabel(goal) : goalLabel(goal);
  const progress = goalProgress(goal, sessions, today);
  return `<div class="goal-meter">
    <div class="goal-meter-label"><strong>${safe(label)}</strong><span>${progress} / ${goal.target} min</span></div>
    ${progressBar(label,progress,goal.target)}
  </div>`;
}

export function ordered(goals) {
  return [...goals].sort((a,b) => (a.period === 'weekly') - (b.period === 'weekly') || !!a.subject - !!b.subject);
}

export const goalsPerPage = 3;

function goalPage(goals, page, item) {
  const pages = Math.ceil(goals.length / goalsPerPage);
  const start = page * goalsPerPage;
  const controls = pages > 1 ? `<div class="goal-pages" role="group" aria-label="Goal pages">
    <button type="button" class="icon-button" data-goal-page="-1" aria-label="Previous goals" aria-disabled="${page === 0}">${icon('left',17)}</button>
    <span aria-live="polite">${page + 1} / ${pages}</span>
    <button type="button" class="icon-button" data-goal-page="1" aria-label="Next goals" aria-disabled="${page === pages - 1}">${icon('right',17)}</button>
  </div>` : '';
  return {items:ordered(goals).slice(start,start + goalsPerPage).map(item).join(''),controls};
}

function empty(message) {
  return `<p class="empty">${safe(message)}</p>`;
}

export function home(profile,data,today,recoverable,page) {
  const goals = goalPage(data.goals,page,goal => progressLine(goal,data.sessions,today,true));
  return `<main id="main" tabindex="-1" class="student-main home">
    <div class="home-intro">
      <h1>${profile.name}</h1>
      ${amount(data.balance)}
      <button type="button" class="button primary start-home" data-view="study">${icon('play',26)}${recoverable ? 'Return to Study' : 'Start Studying'}</button>
      <p class="rate">1 min = 1 point</p>
    </div>
    ${character(profile,'home-characters')}
    <section class="panel home-goals" aria-labelledby="home-goals-title">
      <div class="goal-heading"><h2 id="home-goals-title">My goals</h2>${goals.controls}</div>
      ${goals.items || empty('No study goals yet.')}
    </section>
  </main>`;
}

const button = (label, action, cls = 'primary', i = null, disabled = false) =>
  `<button class="button ${cls}" type="button" data-action="${action}" ${disabled ? 'disabled' : ''}>${i ? icon(i) : ''}${label}</button>`;

function stageCard(study) {
  if (study.recapped) {
    const item = study.recapped;
    return `<div class="study-stage recap-stage"><div class="stage-symbol">${icon('check',32)}</div><h2>Session complete</h2>
      <p>${safe(item.subject)} · ${lengthLabel(durationMs(item.intervals))}</p>
      <p class="earned">+${item.points} ${item.points === 1 ? 'point' : 'points'}</p>
    </div>`;
  }
  const recording = !!study.anchor && study.record.runMode === 'timelapse';
  const preview = study.mode === 'timelapse' && !!study.camera.stream;
  const status = recording ? 'Recording' : 'Camera preview';
  return `<div class="study-stage ${preview ? 'has-camera' : 'timer-stage'}">
    ${preview ? `<video id="camera-view" autoplay muted playsinline aria-label="Silent camera preview"></video>
      <span class="camera-mark ${recording ? 'recording' : ''}">${recording ? '<span></span>' : icon('camera',17)}${status}</span>` : ''}
    ${!preview || study.record ? `<div class="stage-readout ${preview ? 'with-camera' : ''}">
      ${!preview ? `<div class="stage-symbol">${icon(study.mode === 'timelapse' ? 'camera' : 'clock',33)}</div>` : ''}
      <div class="clock" id="elapsed" role="timer" aria-label="Elapsed active time">${clockLabel(study.elapsed())}</div>
      <div class="stage-mode">${study.record ? (study.anchor ? 'Active study time' : 'Paused') :
        study.busy ? 'Opening camera…' : 'Ready when you are'}</div>
    </div>` : ''}
  </div>`;
}

function studyControls(study, data) {
  if (study.recapped) {
    const clip = data.clips.find(item => item.id === study.recapped.clipId);
    return `<div class="recap-actions"><p>Balance <strong>${integer.format(data.balance)} points</strong></p>
      ${clip ? `<button class="button outline" type="button" data-clip="${safe(clip.id)}" data-subject="${safe(study.recapped.subject)}">${icon('play')}Replay clip</button>` : ''}
      <button class="button primary" type="button" data-view="home">Back to Home</button>
    </div>`;
  }
  if (study.blocked) return button('Check again','recover','primary');
  if (study.record) {
    return `<p class="study-details">${safe(study.record.subject)} <span>·</span> ${study.record.runMode === 'timer' ? 'Timer only' : 'Timelapse'}</p>
      <div class="active-actions">
        ${study.failedFinish ? '' : study.anchor ? button('Pause','pause','outline','pause',study.busy) :
          button('Resume','resume','outline','play',study.busy)}
        ${button(study.failedFinish ? 'Retry Finish' : 'Finish','finish','primary',null,study.busy)}
      </div>
      ${!study.anchor && !study.failedFinish && study.record.runMode === 'timelapse' ?
        `<button type="button" class="text-button" data-action="resume-timer" ${study.busy ? 'disabled' : ''}>Resume with Timer only</button>` : ''}`;
  }
  return `<div class="study-setup">
    <label class="select-field subject-select"><span class="select-leading">${icon(subjectIcon(study.subject))}</span><select id="study-subject" aria-label="Study subject" ${study.busy ? 'disabled' : ''}>
      ${subjects.map(subject => `<option ${study.subject === subject ? 'selected' : ''}>${subject}</option>`).join('')}
    </select>${chevron}</label>
    <div class="mode-toggle" role="group" aria-label="Study mode">
      <button type="button" data-mode="timer" aria-pressed="${study.mode === 'timer'}" ${study.busy ? 'disabled' : ''}>Timer only</button>
      <button type="button" data-mode="timelapse" aria-pressed="${study.mode === 'timelapse'}" ${study.busy ? 'disabled' : ''}>${icon('camera',19)} Timelapse</button>
    </div>
  </div>
  <p class="capture-note">${study.mode === 'timer' ? 'Camera off · Saved on this device' : 'Silent · Replay stays on this device. Desktop capture can continue in the background while fresh frames arrive.'}</p>
  ${button('Start session','start','primary','play',study.busy)}`;
}

export function studyView(profile, data, study) {
  return `<main id="main" tabindex="-1" class="student-main study-page">
    <section class="panel study-card" aria-labelledby="study-title">
      <div class="study-heading"><h1 id="study-title">Study</h1><p>1 min = 1 point</p></div>
      ${stageCard(study)}
      ${study.message ? `<p class="study-status" role="status">${safe(study.message)}</p>` : ''}
      ${studyControls(study,data)}
    </section>
    <aside class="study-side" aria-label="Current points balance">
      ${character(profile,'study-characters')}
      <div class="panel study-wallet">${amount(data.balance,true)}</div>
    </aside>
  </main>`;
}

function childPicker(selected) {
  return `<div class="child-picker" role="group" aria-label="Select student">${Object.values(profiles).map(profile =>
    `<button type="button" class="child-pick ${profile.theme}" data-child="${profile.id}" aria-pressed="${selected === profile.id}">${img('portrait-' + profile.child)}<span>${profile.name}</span></button>`
  ).join('')}</div>`;
}

function dayAppearance(day, data, today, parent) {
  if (day > today) return {minutes:0, level:0, met:false, future:true, has:false};
  const window = dayWindow(day);
  const sessions = daySessions(data.sessions, day);
  const active = minutes(sessions.reduce((sum, session) => sum + timeInWindow(session,window),0));
  const applicable = parent ? data.goals.filter(goal => goal.period === 'daily') : [];
  return {minutes:active, level:active >= 45 ? 4 : active >= 30 ? 3 : active >= 15 ? 2 : active > 0 ? 1 : 0,
    met:applicable.length > 0 && applicable.every(goal => goalProgress(goal,sessions,day) >= goal.target), future:false, has:sessions.length > 0};
}

function calendar(calendarData,data,today,parent) {
  return `<section class="panel calendar" aria-label="Study calendar">
    <div class="calendar-heading">
      <button type="button" class="icon-button" data-month="-1" aria-label="Previous month">${icon('left',20)}</button>
      <h2>${monthText.format(asDate(calendarData.month))}</h2>
      <button type="button" class="icon-button" data-month="1" aria-label="Next month">${icon('right',20)}</button>
    </div>
    <div class="calendar-grid">
      ${['Mo','Tu','We','Th','Fr','Sa','Su'].map(day => `<span class="weekday" aria-hidden="true">${day}</span>`).join('')}
      ${monthDays(calendarData.month).map(day => {
        if (!day) return '<span></span>';
        const appearance = dayAppearance(day,data,today,parent);
        const detail = appearance.has ? ', ' + appearance.minutes + ' study minutes' : '';
        return `<button type="button" class="date level-${appearance.level} ${appearance.future ? 'future' : ''}" data-date="${day}"
          aria-label="${longDay.format(asDate(day))}${detail}${appearance.met ? ', daily goals met' : ''}"
          ${day === today ? 'aria-current="date"' : ''} aria-pressed="${calendarData.selected === day}">
          <span>${asDate(day).getDate()}</span>${appearance.met ? `<i class="goal-met">${icon('check',11)}</i>` :
            !parent && appearance.has ? '<i class="study-dot"></i>' : ''}
        </button>`;
      }).join('')}
    </div>
    ${parent ? `<div class="legend" aria-label="Calendar legend"><span>Study time (minutes)</span>
      ${['0','1–14','15–29','30–44','45+'].map((label,i) => `<span><i class="level-${i}"></i>${label}</span>`).join('')}
      <span><i class="goal-met">${icon('check',10)}</i>Goal met</span></div>` : ''}
  </section>`;
}

function creditDay(session) {
  const lastActive = session.intervals.at(-1)?.[1];
  const time = lastActive && durationMs(session.intervals) > 0 ? lastActive - 1 : session.start;
  return dateKey(new Date(time));
}

function sessionRow(session, selected, bounds, available, parent) {
  const length = lengthLabel(timeInWindow(session,bounds));
  const caption = session.mode === 'timer' ? 'Timer only' : available ? '' : 'Clip unavailable';
  const preview = available ? `<button class="thumbnail" type="button" data-clip="${safe(session.clipId)}" data-subject="${safe(session.subject)}"
    aria-label="Play ${safe(session.subject)} clip from ${timeText.format(new Date(session.start))}"><img alt="" data-thumbnail="${safe(session.clipId)}">
    <span class="play-chip">${icon('play',21)}</span></button>` :
    `<div class="thumbnail unavailable">${icon(session.mode === 'timer' ? 'clock' : 'camera',26)}<span>${caption}</span></div>`;
  return `<li class="session-row">
    ${preview}
    <div class="session-meta">
      <div class="session-subject">${!parent ? `<span class="subject-icon">${icon(subjectIcon(session.subject),20)}</span>` : ''}<strong>${safe(session.subject)}</strong></div>
      <div class="session-time">${timeText.format(new Date(Math.max(session.start,bounds[0])))}${parent ? '' : ' · ' + length}</div>
    </div>
    ${parent ? `<strong class="session-number">${length}</strong>` : `<strong class="session-number">${creditDay(session) === selected ? '+' + session.points + ' pts' : ''}</strong>`}
  </li>`;
}

function sessionList(data,selected,parent) {
  const rows = daySessions(data.sessions, selected);
  const window = dayWindow(selected);
  const duration = minutes(rows.reduce((sum,session) => sum + timeInWindow(session,window),0));
  const points = rows.reduce((sum, session) => sum + (creditDay(session) === selected ? session.points : 0),0);
  const count = rows.length + (rows.length === 1 ? ' session' : ' sessions');
  return `<section class="panel session-list" aria-labelledby="sessions-date">
    <div class="day-header"><h2 id="sessions-date">${longDate.format(asDate(selected))}</h2>
      <p>${count} <span>·</span> ${duration} min${parent ? '' : ' <span>·</span> +' + points + ' pts'}</p></div>
    ${rows.length ? `<ul class="rows" data-session-day="${selected}" tabindex="0" aria-label="Sessions for the selected day">${rows.map(session => sessionRow(session,selected,window,data.clips.some(clip => clip.id === session.clipId),parent)).join('')}</ul>` :
      empty('No sessions on this day')}
  </section>`;
}

export function studentSessions(profile,data,calendarData,today) {
  return `<main id="main" tabindex="-1" class="student-main student-sessions">
    <h1>My Sessions</h1>
    <div class="session-layout"><div class="calendar-column">${calendar(calendarData,data,today,false)}${character(profile,'session-characters')}</div>
      ${sessionList(data,calendarData.selected,false)}</div>
  </main>`;
}

export function dashboard(profile,data,calendarData,today,page) {
  const goals = goalPage(data.goals,page,goal => progressLine(goal,data.sessions,today));
  return `<main id="main" tabindex="-1" class="parent-main dashboard">
    <section class="panel custom-goals" aria-labelledby="custom-title">
      <div class="parent-banner"><div class="goal-heading"><h1 id="custom-title">Custom goals</h1>${goals.controls}</div>${childPicker(profile.id)}</div>
      ${data.goals.length ? `<div class="dashboard-goals">${goals.items}</div>` :
        '<p class="empty">No study goals yet. <button class="text-button" type="button" data-view="goals" data-add="true">Add goal</button></p>'}
    </section>
    <div class="session-layout">${calendar(calendarData,data,today,true)}${sessionList(data,calendarData.selected,true)}</div>
  </main>`;
}

function goalRow(goal,sessions,today,selected) {
  const label = goalLabel(goal);
  const progress = goalProgress(goal,sessions,today);
  const symbol = goal.subject ? subjectIcon(goal.subject) : goal.period === 'daily' ? 'book' : 'calendar';
  return `<button type="button" class="goal-row" data-goal="${safe(goal.id)}" aria-pressed="${selected}">
    <span class="goal-icon">${icon(symbol,29)}</span>
    <span class="goal-description"><strong>${safe(label)} ${icon('pencil',15)}</strong><span>${safe(goal.subject || 'All subjects')}</span></span>
    <span class="goal-summary"><span><strong>${progress} / ${goal.target} min</strong><span>${Math.round(progress/goal.target*100)}%</span></span>
      <span class="goal-bar" aria-hidden="true"><span style="width:${Math.min(progress/goal.target*100,100)}%"></span></span>
    </span>
  </button>`;
}

export function targetSummary(goal) {
  return /^(\d+)$/.test(goal.target) && Number(goal.target) > 0 ?
    goal.target + ' minutes of ' + (goal.subject ? goal.subject.toLowerCase() : 'study') +
      (goal.period === 'daily' ? ' each day' : ' each week') : 'Enter a positive whole number of minutes.';
}

function goalEditor(editor) {
  if (!editor) return `<section class="panel goal-editor" aria-labelledby="editor-title"><h2 id="editor-title">Edit goal</h2>${empty('Select a goal to edit or add a new one.')}</section>`;
  const {draft, original} = editor;
  return `<section class="panel goal-editor" aria-labelledby="editor-title"><h2 id="editor-title">${original ? 'Edit goal' : 'Add goal'}</h2>
    <form id="goal-form">
      <label class="form-field" for="goal-subject">Subject</label><div class="select-field goal-subject"><select class="goal-subject-input" id="goal-subject" name="subject">${[['','All subjects'],...subjects.map(s => [s,s])].map(([value,label]) =>
        `<option value="${value}" ${value === draft.subject ? 'selected' : ''}>${label}</option>`).join('')}</select>${chevron}</div>
      <fieldset class="period-field">
        <legend>Period</legend><div>
          ${[['daily','Daily'],['weekly','Weekly']].map(([value,label]) => `<label><input type="radio" name="period" value="${value}" ${value === draft.period ? 'checked' : ''}><span>${label}</span></label>`).join('')}
        </div>
      </fieldset>
      <label class="form-field" for="goal-target">Target time</label>
      <div class="target-field">
        <div><button type="button" class="icon-button" data-step="-5" aria-label="Subtract five minutes">${icon('minus',19)}</button>
        <input type="text" name="target" id="goal-target" required inputmode="numeric" pattern="[0-9]+" value="${safe(draft.target)}">
        <button type="button" class="icon-button" data-step="5" aria-label="Add five minutes">${icon('plus',19)}</button></div><span>minutes</span>
      </div>
      <p class="target-summary" id="target-summary">${safe(targetSummary(draft))}</p>
      <button class="button primary" type="submit">${original ? 'Save changes' : 'Save goal'}</button>
      <div class="editor-footer"><button class="text-button" type="button" data-cancel-goal>Cancel</button>
      ${original ? '<button class="text-button danger" type="button" data-remove-goal>Remove goal</button>' : ''}</div>
    </form></section>`;
}

export function goalsView(profile,data,editor,today,page,editorOpen) {
  const goals = goalPage(data.goals,page,goal => goalRow(goal,data.sessions,today,editor?.original?.id === goal.id));
  return `<main id="main" tabindex="-1" class="parent-main parent-goals">
    <div class="parent-banner goals-banner"><h1>${profile.name}’s goals</h1>${childPicker(profile.id)}</div>
    <div class="goals-layout" data-goal-pane="${editorOpen ? 'editor' : 'list'}">
      <section class="panel goal-list" aria-labelledby="active-goals-title">
        <div class="panel-heading"><div class="goal-heading"><h2 id="active-goals-title">Active goals</h2>${goals.controls}</div><button class="button outline" type="button" data-new-goal>${icon('plus',20)}Add goal</button></div>
        ${data.goals.length ? `<div class="goal-rows">${goals.items}</div>` :
          empty('No active goals for ' + profile.name + '.')}
      </section>
      ${goalEditor(editor)}
    </div>
  </main>`;
}
