import * as store from './storage.js';
import { Study } from './study.js';
import { asDate, clockLabel, dateKey, profiles } from './domain.js';
import { dashboard, goalsPerPage, goalsView, header, home, icon, ordered, safe, studentSessions, studyView, targetSummary } from './views.js';

const root = document.querySelector('#app');
const replay = document.querySelector('#replay');
const info = document.querySelector('#info');
const validViews = {parent:['dashboard','goals'], sam:['home','study','sessions'], mia:['home','study','sessions']};
const initialRole = sessionStorage.getItem('merit-role');
let role = Object.hasOwn(validViews, initialRole) ? initialRole : 'sam';
let parentChild = profiles[sessionStorage.getItem('merit-child')]?.id ?? 'sam';
let view = validViews[role].includes(location.hash.slice(1)) ? location.hash.slice(1) : validViews[role][0];
let data = {sessions:[], goals:[], clips:[], balance:0};
const calendars = {};
let editor;
let editorOpen = false;
let goalPage = 0;
let notice = '';
let transition = false;
let queuedRole;
let initialized = false;
let renderIndex = 0;
let dataIndex = 0;
let replayIndex = 0;
let thumbnailURLs = [];
let playback;

const study = new Study(store, refresh => {
  if (!initialized || transition) return;
  if (refresh) void refreshData();
  else render();
}, elapsed => {
  const timer = document.querySelector('#elapsed');
  if (timer) timer.textContent = clockLabel(elapsed);
});

const studentId = () => role === 'parent' ? parentChild : role;
const today = () => dateKey(new Date());
const calendarKey = () => role + ':' + studentId();
const getCalendar = () => calendars[calendarKey()] ??= {month:today(), selected:today()};

function remember() {
  history.replaceState(null,'','#' + view);
  sessionStorage.setItem('merit-role',role);
  sessionStorage.setItem('merit-child',parentChild);
}

function preserveFocus() {
  const focused = document.activeElement;
  if (!root.contains(focused)) return undefined;
  if (focused.id) return '#' + CSS.escape(focused.id);
  for (const attr of ['data-clip','data-date','data-child','data-goal','data-view','data-month','data-mode','data-action','data-goal-page','data-session-day']) {
    if (focused.hasAttribute(attr)) {
      return focused.tagName.toLowerCase() + '[' + attr + '="' + CSS.escape(focused.getAttribute(attr)) + '"]';
    }
  }
  return undefined;
}

function render({focusMain = false} = {}) {
  const index = ++renderIndex;
  const focused = preserveFocus();
  const previousRows = root.querySelector('.rows');
  const previousScrollTop = previousRows?.scrollTop;
  thumbnailURLs.forEach(url => URL.revokeObjectURL(url));
  thumbnailURLs = [];
  const profile = profiles[studentId()];
  const activeRecording = role !== 'parent' && study.anchor && study.record.runMode === 'timelapse';
  document.body.className = role === 'parent' ? 'parent' : profile.theme;
  document.title = activeRecording ? '● Recording · Merit' : 'Merit';
  const currentDay = today();
  goalPage = Math.min(goalPage, Math.max(0, Math.ceil(data.goals.length / goalsPerPage) - 1));
  let content;
  switch (view) {
    case 'dashboard': content = dashboard(profile,data,getCalendar(),currentDay,goalPage); break;
    case 'goals': content = goalsView(profile,data,editor,currentDay,goalPage,editorOpen); break;
    case 'study': content = studyView(profile,data,study); break;
    case 'sessions': content = studentSessions(profile,data,getCalendar(),currentDay); break;
    default: content = home(profile,data,currentDay,Boolean(study.record),goalPage); break;
  }
  root.innerHTML = header(role,view,activeRecording) + (notice ? `<p class="notice" role="status">${safe(notice)}</p>` : '') + content;
  if (focusMain) root.querySelector('#main').focus({preventScroll:true});
  else if (focused) root.querySelector(focused)?.focus({preventScroll:true});
  const rows = root.querySelector('.rows');
  if (!focusMain && rows && previousRows?.dataset.sessionDay === rows.dataset.sessionDay) rows.scrollTop = previousScrollTop;
  const video = root.querySelector('#camera-view');
  if (video) study.mount(video);
  for (const thumbnail of root.querySelectorAll('[data-thumbnail]')) {
    store.getClip(profile.id,thumbnail.dataset.thumbnail,{thumbnail:true}).then(([frame]) => {
      if (!frame || index !== renderIndex) return;
      if (typeof frame === 'string') thumbnail.src = frame;
      else {
        const url = URL.createObjectURL(frame);
        thumbnailURLs.push(url);
        thumbnail.src = url;
      }
    }).catch(() => {});
  }
}

async function refreshData(options) {
  const profile = studentId();
  const index = ++dataIndex;
  const snapshot = await store.readProfile(profile);
  if (profile !== studentId() || dataIndex !== index) return;
  data = snapshot;
  if (!transition) render(options);
}

function makeEditor(goal) {
  return {original:goal ?? null, draft:goal ? {...goal, target:String(goal.target)} :
    {id:crypto.randomUUID(), studentId:studentId(), target:'30', subject:'', period:'daily'}};
}

function defaultEditor() {
  const initial = data.goals.find(goal => goal.subject && goal.period === 'weekly') ?? data.goals[0];
  editor = initial ? makeEditor(initial) : undefined;
}

function isDirty() {
  if (!editor) return false;
  const initial = editor.original ?? {subject:'',target:30,period:'daily'};
  return ['subject','target','period'].some(key => String(initial[key]) !== String(editor.draft[key]));
}

function discardAllowed() {
  return !isDirty() || window.confirm('Discard your unsaved goal changes?');
}

function closeReplay() {
  replayIndex++;
  if (replay.open) replay.close();
  clearPlayback();
}

function finishTransition(options) {
  const next = queuedRole;
  queuedRole = undefined;
  transition = false;
  render(options);
  if (next && next !== role) void switchRole(next);
}

async function navigate(target, addGoal = false) {
  if (transition || study.busy || !validViews[role].includes(target)) return;
  if (target === view && !addGoal) return;
  if (view === 'goals' && !discardAllowed()) return;
  transition = true;
  try {
    closeReplay();
    notice = '';
    if (view === 'study') {
      await study.leave();
      if (!study.record && !study.blocked) study.resetUI();
    }
    editor = undefined;
    editorOpen = addGoal;
    goalPage = 0;
    view = target;
    if (target === 'goals') {
      if (addGoal) editor = makeEditor();
      else defaultEditor();
    }
    remember();
    await refreshData();
  } finally {
    finishTransition({focusMain:true});
  }
}

async function switchRole(next) {
  if (transition) { queuedRole = next; return; }
  if (next === role) return;
  if (study.busy || !discardAllowed()) {
    document.querySelector('#demo-role').value = role;
    return;
  }
  transition = true;
  try {
    closeReplay();
    await study.select(next === 'parent' ? null : next);
    role = next;
    view = validViews[role][0];
    editor = undefined;
    editorOpen = false;
    goalPage = 0;
    notice = '';
    remember();
    await refreshData();
  } catch (error) {
    notice = error.message || 'Merit could not switch roles.';
  } finally {
    finishTransition({focusMain:true});
  }
}

async function switchChild(next) {
  if (role !== 'parent' || next === parentChild || transition || !discardAllowed()) return;
  transition = true;
  try {
    closeReplay();
    root.querySelector('.rows')?.scrollTo(0,0);
    parentChild = next;
    notice = '';
    editor = undefined;
    editorOpen = false;
    goalPage = 0;
    // Each child retains their own selected date when switching.
    remember();
    await refreshData();
    if (view === 'goals') defaultEditor();
  } finally {
    finishTransition();
  }
}

function showEditor(goal) {
  if (role !== 'parent' || !discardAllowed()) return;
  editor = makeEditor(goal);
  editorOpen = true;
  notice = '';
  render();
  root.querySelector('#editor-title')?.setAttribute('tabindex','-1');
  root.querySelector('#editor-title')?.focus({preventScroll:true});
}

async function editSubmit(form) {
  if (role !== 'parent' || transition || !editor) return;
  const target = form.elements.target;
  const value = Number(target.value);
  if (!/^\d+$/.test(target.value) || !Number.isSafeInteger(value) || value <= 0) {
    target.setCustomValidity('Enter a positive whole number of minutes.');
    target.reportValidity();
    return;
  }
  transition = true;
  const goal = {...editor.draft, target:value};
  try {
    await store.saveGoal(goal);
    editor = makeEditor(goal);
    editorOpen = false;
    notice = 'Goal saved.';
    await refreshData();
    goalPage = Math.max(0, Math.floor(ordered(data.goals).findIndex(item => item.id === goal.id) / goalsPerPage));
  } catch (error) {
    notice = error.message || 'The goal could not be saved.';
  } finally {
    finishTransition();
  }
}

async function removeGoal() {
  if (role !== 'parent' || transition || !editor?.original || !window.confirm('Remove this study goal?')) return;
  transition = true;
  try {
    await store.removeGoal(studentId(),editor.original.id);
    editor = undefined;
    editorOpen = false;
    notice = 'Goal removed.';
    await refreshData();
  } catch {
    notice = 'The goal could not be removed. Try again.';
  } finally {
    finishTransition();
  }
}

function updateDraft(form) {
  editor.draft = {...editor.draft, subject:form.elements.subject.value, period:form.elements.period.value,
    target:form.elements.target.value};
  form.elements.target.setCustomValidity('');
  form.querySelector('#target-summary').textContent = targetSummary(editor.draft);
}

function clearPlayback() {
  if (!playback) return;
  clearInterval(playback.timer);
  playback.urls.forEach(url => { if (url.startsWith('blob:')) URL.revokeObjectURL(url); });
  playback = undefined;
}

async function openReplay(clipId,subject) {
  const id = studentId();
  closeReplay();
  const index = replayIndex;
  try {
    await store.purgeExpired();
    const frames = await store.getClip(id,clipId);
    if (id !== studentId() || index !== replayIndex) return;
    if (!frames.length) {
      notice = 'This clip is unavailable or has expired.';
      await refreshData();
      return;
    }
    const urls = frames.map(frame => typeof frame === 'string' ? frame : URL.createObjectURL(frame));
    const sample = typeof frames[0] === 'string';
    playback = {id, clipId, urls, frame:0, timer:null};
    replay.innerHTML = `<div class="dialog-header"><div><h2 id="replay-title">${safe(subject)} timelapse</h2>
      <p>${sample ? 'Demo replay' : 'Silent replay · Stored on this device'}</p></div>
      <button type="button" class="icon-button" data-close-replay aria-label="Close replay">×</button></div>
      <img class="replay-image" src="${urls[0]}" alt="Desk timelapse frame">
      <div class="playback-controls">
        <button type="button" class="button primary" data-play-replay>${icon('play',19)}Play</button>
        <input type="range" aria-label="Seek replay" min="0" max="${urls.length - 1}" value="0" ${urls.length === 1 ? 'disabled' : ''}>
        <output aria-live="off">1 / ${urls.length}</output>
      </div><button type="button" class="text-button danger" data-delete-clip>Delete clip</button>`;
    replay.showModal();
  } catch {
    notice = 'This clip could not be opened. Try again.';
    render();
  }
}

function showFrame(frame) {
  if (!playback) return;
  playback.frame = frame;
  replay.querySelector('img').src = playback.urls[frame];
  replay.querySelector('input').value = frame;
  replay.querySelector('output').textContent = (frame + 1) + ' / ' + playback.urls.length;
}

async function togglePlayback() {
  if (!playback) return;
  const control = replay.querySelector('[data-play-replay]');
  if (playback.timer) {
    clearInterval(playback.timer);
    playback.timer = null;
    control.innerHTML = icon('play',19) + 'Play';
    return;
  }
  const current = playback;
  control.disabled = true;
  try {
    await store.purgeExpired();
    if (!(await store.getClip(current.id,current.clipId,{thumbnail:true})).length) {
      if (playback === current) {
        closeReplay();
        notice = 'This clip is unavailable or has expired.';
        await refreshData();
      }
      return;
    }
  } catch {
    if (playback === current) {
      closeReplay();
      notice = 'This clip could not be played. Try again.';
      render();
    }
    return;
  } finally { control.disabled = false; }
  if (playback !== current) return;
  if (playback.frame >= playback.urls.length - 1) showFrame(0);
  control.innerHTML = icon('pause',19) + 'Pause';
  playback.timer = setInterval(() => {
    if (playback.frame >= playback.urls.length - 1) void togglePlayback();
    else showFrame(playback.frame + 1);
  }, 250);
}

async function deletePlayback() {
  if (!playback || !window.confirm('Delete this timelapse? The study time and points will stay.')) return;
  try {
    await store.deleteClip(playback.id,playback.clipId);
    closeReplay();
    notice = 'Clip deleted.';
    await refreshData();
  } catch {
    closeReplay();
    notice = 'The clip could not be deleted. Try again.';
    render();
  }
}

const actions = {
  start:() => study.start(), pause:() => study.pause(), resume:() => study.resume(),
  'resume-timer':() => study.resume(true), finish:() => study.finish(), recover:() => study.recover()
};

root.addEventListener('click', async event => {
  const button = event.target.closest('button,a[data-view]');
  if (!button || transition) return;
  const d = button.dataset;
  try {
    if (d.view) {
      event.preventDefault();
      await navigate(d.view,d.add === 'true');
    } else if ('info' in d) info.showModal();
    else if (d.child) await switchChild(d.child);
    else if (d.date) {
      root.querySelector('.rows')?.scrollTo(0,0);
      getCalendar().selected = d.date;
      await store.purgeExpired();
      await refreshData();
    } else if (d.month) {
      const calendar = getCalendar();
      const month = asDate(calendar.month);
      month.setDate(1);
      month.setMonth(month.getMonth() + Number(d.month));
      calendar.month = dateKey(month);
      render();
    } else if (d.goalPage && button.getAttribute('aria-disabled') !== 'true') {
      goalPage += Number(d.goalPage);
      render();
    } else if ('newGoal' in d) showEditor();
    else if (d.goal) {
      const goal = data.goals.find(item => item.id === d.goal);
      if (goal) showEditor(goal);
    } else if ('cancelGoal' in d) {
      editor = undefined;
      editorOpen = false;
      notice = '';
      render();
      root.querySelector('[data-new-goal]')?.focus();
    } else if ('removeGoal' in d) await removeGoal();
    else if (d.step && editor) {
      const form = button.closest('form');
      const value = Number(form.elements.target.value) || 0;
      form.elements.target.value = Math.min(Number.MAX_SAFE_INTEGER,Math.max(1,value + Number(d.step)));
      updateDraft(form);
    } else if (d.mode && view === 'study') await study.chooseMode(d.mode);
    else if (d.action && view === 'study') await actions[d.action]();
    else if (d.clip) await openReplay(d.clip,d.subject);
  } catch {
    notice = 'Merit could not complete that action. Try again.';
    render();
  }
});

root.addEventListener('input', event => {
  if (event.target.form?.id === 'goal-form' && editor) updateDraft(event.target.form);
});
root.addEventListener('change', event => {
  if (event.target.id === 'demo-role') void switchRole(event.target.value);
  else if (event.target.id === 'study-subject') {
    study.subject = event.target.value;
    render();
  }
});
root.addEventListener('submit', event => {
  if (event.target.id !== 'goal-form') return;
  event.preventDefault();
  void editSubmit(event.target);
});

replay.addEventListener('click', event => {
  if (event.target.closest('[data-close-replay]')) closeReplay();
  else if (event.target.closest('[data-play-replay]')) void togglePlayback();
  else if (event.target.closest('[data-delete-clip]')) void deletePlayback();
});
replay.addEventListener('input', event => {
  if (event.target.matches('input[type="range"]')) showFrame(Number(event.target.value));
});
replay.addEventListener('close', () => {
  if (!replay.open) clearPlayback();
});
info.addEventListener('click', async event => {
  if (event.target.closest('[data-close-info]')) info.close();
  if (!event.target.closest('[data-reset-demo]') || transition ||
      !window.confirm('Reset Merit? This clears local sessions, points, goals and clips, then restores the fictional samples.')) return;
  transition = true;
  try {
    await store.reset();
    info.close();
    await study.select('sam');
    role = parentChild = 'sam';
    view = 'home';
    for (const key of Object.keys(calendars)) delete calendars[key];
    editor = undefined;
    editorOpen = false;
    goalPage = 0;
    notice = 'Demo reset.';
    remember();
    await refreshData();
  } catch (error) {
    info.close();
    notice = error.message || 'The demo could not be reset.';
  } finally {
    finishTransition({focusMain:true});
  }
});
window.addEventListener('beforeunload', event => {
  if (isDirty()) { event.preventDefault(); event.returnValue = ''; }
});
store.subscribe(async event => {
  if (!initialized || transition || ![studentId(),'clips','reset'].includes(event.data)) return;
  if (playback && (event.data === 'clips' || event.data === 'reset')) {
    const current = playback;
    const available = await store.getClip(current.id,current.clipId,{thumbnail:true}).catch(() => []);
    if (playback === current && !available.length) closeReplay();
  }
  if (event.data === 'reset') {
    editor = undefined;
    editorOpen = false;
    goalPage = 0;
    for (const key of Object.keys(calendars)) delete calendars[key];
  }
  await refreshData().catch(() => {});
});
let currentDay = today();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && initialized) {
    void store.purgeExpired().then(() => refreshData()).catch(() => {});
  }
});
setInterval(() => {
  if (!initialized || currentDay === today()) return;
  currentDay = today();
  void store.purgeExpired().then(() => refreshData()).catch(() => {});
}, 30_000);

async function initialize() {
  try {
    await store.initialize();
    await store.purgeExpired();
    await study.select(role === 'parent' ? null : role);
    data = await store.readProfile(studentId());
    if (view === 'goals') defaultEditor();
    initialized = true;
    remember();
    render();
    if ('serviceWorker' in navigator) await navigator.serviceWorker.register('/sw.js').catch(() => {});
  } catch {
    root.innerHTML = '<main id="main" tabindex="-1" class="startup"><h1>Merit could not open</h1><p>Browser storage must be available on this device. Check storage settings and reload.</p></main>';
  }
}
void initialize();
