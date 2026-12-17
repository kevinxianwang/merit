import { accountFieldLimits, award, demoAccounts, durationMs, expiryMs, profiles } from './domain.js';
import { sampleData } from './seed.js';

let name = 'merit-local-v1';
const stores = ['sessions', 'goals', 'credits', 'clips', 'frames', 'active', 'meta'];
let database;
let changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel('merit-data') : null;

export function useAccount(userId) {
  if (database) throw new Error('Reload to switch accounts.');
  name = 'merit-device-' + userId;
  changes?.close();
  changes = new BroadcastChannel(name);
}

const request = operation => new Promise((resolve, reject) => {
  operation.onsuccess = () => resolve(operation.result);
  operation.onerror = () => reject(operation.error);
});

function open() {
  database ??= new Promise((resolve, reject) => {
    const upgrade = indexedDB.open(name, 1);
    upgrade.onupgradeneeded = () => {
      const db = upgrade.result;
      for (const store of name === 'merit-local-v1' ? stores : ['active']) {
        const keyPath = store === 'frames' ? ['clipId','sequence'] : store === 'active' ? 'studentId' : 'id';
        const table = db.createObjectStore(store, {keyPath});
        if (['sessions','goals','credits','clips'].includes(store)) table.createIndex('student', 'studentId');
        if (store === 'frames') table.createIndex('clip', 'clipId');
      }
    };
    upgrade.onsuccess = () => resolve(upgrade.result);
    upgrade.onerror = () => reject(upgrade.error);
  }).catch(error => { database = null; throw error; });
  return database;
}

async function transaction(names, mode, work) {
  const db = await open();
  const tx = db.transaction(names, mode);
  const complete = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('Transaction cancelled'));
  });
  const tables = Object.fromEntries(names.map(key => [key,tx.objectStore(key)]));
  try {
    const result = await work(tables);
    await complete;
    return result;
  } catch (error) {
    try { tx.abort(); } catch { /* It may already have completed. */ }
    await complete.catch(() => {});
    throw error;
  }
}

function seed(tables, now) {
  const { sessions, goals, clips } = sampleData(now);
  for (const session of sessions) {
    tables.sessions.add(session);
    tables.credits.add({id:session.id, studentId:session.studentId, points:session.points});
  }
  for (const goal of goals) tables.goals.add(goal);
  for (const clip of clips) tables.clips.add(clip);
  tables.meta.put({id:'initialized'});
}

export function initialize(now = new Date()) {
  return transaction(stores, 'readwrite', async tables => {
    if (!(await request(tables.meta.get('initialized')))) seed(tables, now);
  });
}

export async function reset() {
  await transaction(stores, 'readwrite', async tables => {
    if ((await request(tables.active.count())) > 0) throw new Error('Finish open study sessions before resetting the demo.');
    for (const table of Object.values(tables)) table.clear();
    seed(tables, new Date());
  });
  changes?.postMessage('reset');
}

export async function readProfile(studentId) {
  return transaction(['sessions','goals','credits','clips'], 'readonly', async tables => {
    const [sessions, goals, credits, clips] = await Promise.all(
      Object.values(tables).map(table => request(table.index('student').getAll(studentId)))
    );
    return {sessions, goals, clips, balance:credits.reduce((sum, credit) => sum + credit.points, 0)};
  });
}

export function subscribe(callback) {
  changes?.addEventListener('message', callback);
}

async function linkedStudentIds(meta) {
  const family = await request(meta.get('family-links'));
  return family?.studentIds ?? Object.keys(profiles);
}

async function accountOverrides(meta) {
  return (await request(meta.get('account-settings')))?.accounts ?? {};
}

export function readSettings() {
  return transaction(['meta'], 'readonly', async ({meta}) => {
    const [links, overrides] = await Promise.all([linkedStudentIds(meta), accountOverrides(meta)]);
    const accounts = Object.fromEntries(Object.entries(demoAccounts).map(([id, details]) => [id,{...details,...overrides[id]}]));
    return {links,accounts};
  });
}

export async function saveAccount(id, changesByField) {
  if (!Object.hasOwn(demoAccounts,id)) throw new Error('Demo account is unavailable.');
  const updates = {};
  for (const [field,maximum] of Object.entries(accountFieldLimits)) {
    if (!Object.hasOwn(changesByField,field)) continue;
    const value = changesByField[field];
    if (typeof value !== 'string' || !value.trim() || value.length > maximum) {
      throw new Error('Enter a valid name, username and demo password.');
    }
    updates[field] = field === 'password' ? value : value.trim();
  }
  if (!Object.keys(updates).length) return;
  const account = await transaction(['meta'], 'readwrite', async ({meta}) => {
    const accounts = await accountOverrides(meta);
    if (updates.username && Object.keys(demoAccounts).some(other => other !== id &&
      (accounts[other]?.username ?? demoAccounts[other].username).toLowerCase() === updates.username.toLowerCase())) {
      throw new Error('That username is already in use.');
    }
    accounts[id] = {...accounts[id],...updates};
    meta.put({id:'account-settings',accounts});
    return {...demoAccounts[id],...accounts[id]};
  });
  changes?.postMessage('account-settings');
  return account;
}

export async function setFamilyLink(studentId, linked) {
  if (!Object.hasOwn(profiles, studentId)) throw new Error('Student profile is unavailable.');
  const changed = await transaction(['meta'], 'readwrite', async ({meta}) => {
    const studentIds = await linkedStudentIds(meta);
    if (studentIds.includes(studentId) === linked) return false;
    const updated = Object.keys(profiles).filter(id => id === studentId ? linked : studentIds.includes(id));
    meta.put({id:'family-links', studentIds:updated});
    return true;
  });
  if (changed) changes?.postMessage('family-links');
  return changed;
}

export async function saveGoal(goal) {
  if (!Number.isSafeInteger(goal.target) || goal.target < 1) throw new Error('Enter a positive whole number of minutes.');
  await transaction(['goals'], 'readwrite', async ({goals}) => {
    const found = await request(goals.get(goal.id));
    if (found && found.studentId !== goal.studentId) throw new Error('Goal belongs to another student.');
    goals.put(goal);
  });
  changes?.postMessage(goal.studentId);
}

export async function removeGoal(studentId, id) {
  await transaction(['goals'], 'readwrite', async ({goals}) => {
    if ((await request(goals.get(id)))?.studentId === studentId) goals.delete(id);
  });
  changes?.postMessage(studentId);
}

export function getActive(studentId) {
  return transaction(['active'], 'readonly', ({active}) => request(active.get(studentId)));
}

export function claimActive(record, {recover = false, webLock = false} = {}) {
  return transaction(['active'], 'readwrite', async ({active}) => {
    const existing = await request(active.get(record.studentId));
    if (existing && (!recover || existing.id !== record.id ||
      (!webLock && existing.owner && Date.now() - existing.updatedAt < 12_000))) {
      throw new Error('This student already has a study session open.');
    }
    if (recover && !existing) throw new Error('This study session already ended.');
    active.put(record);
  });
}

function verifyOwner(existing, record) {
  if (!existing || existing.id !== record.id || existing.owner !== record.owner) {
    throw new Error('This study session is open in another tab or has already ended.');
  }
}

export function checkpoint(record, release = false) {
  return transaction(['active'], 'readwrite', async ({active}) => {
    verifyOwner(await request(active.get(record.studentId)), record);
    active.put(release ? {...record, owner:null} : record);
  });
}

export function saveFrame(record, sequence, blob) {
  return transaction(['frames','active'], 'readwrite', async ({frames, active}) => {
    verifyOwner(await request(active.get(record.studentId)), record);
    frames.put({clipId:record.id, sequence, studentId:record.studentId, blob});
    active.put(record);
  });
}

export function clearCompletedTimer(record) {
  return transaction(['active'], 'readwrite', async ({active}) => {
    const current = await request(active.get(record.studentId));
    if (!current || current.id !== record.id) return;
    verifyOwner(current,record);
    active.delete(record.studentId);
  });
}

export async function finishSession(record) {
  const session = await transaction(['active','sessions','credits','meta','frames','clips'], 'readwrite', async tables => {
    const {active, sessions, credits, meta, frames, clips} = tables;
    const prior = await request(sessions.get(record.id));
    if (prior?.studentId === record.studentId) return prior;
    verifyOwner(await request(active.get(record.studentId)), record);
    const remainder = await request(meta.get('remainder:' + record.studentId));
    const earned = award(durationMs(record.intervals), remainder?.ms ?? 0);
    const frameCount = await request(frames.index('clip').count(record.id));
    const { id, studentId, subject, start, end, intervals, mode } = record;
    const result = {id, studentId, subject, start, end, intervals, mode, state:'finished',
      points:earned.points, clipId:frameCount ? id : null};
    sessions.add(result);
    credits.add({id, studentId, points:earned.points});
    meta.put({id:'remainder:' + studentId, ms:earned.remainderMs});
    if (frameCount) clips.add({id, studentId, end});
    active.delete(studentId);
    return result;
  });
  changes?.postMessage(record.studentId);
  return session;
}

async function eraseClip(tables, clip) {
  const keys = await request(tables.frames.index('clip').getAllKeys(clip.id));
  for (const key of keys) tables.frames.delete(key);
  tables.clips.delete(clip.id);
}

export async function purgeExpired(now = Date.now()) {
  const changed = await transaction(['clips','frames'], 'readwrite', async tables => {
    const expired = (await request(tables.clips.getAll())).filter(clip => now - clip.end >= expiryMs);
    for (const clip of expired) await eraseClip(tables, clip);
    return expired.length;
  });
  if (changed) changes?.postMessage('clips');
}

export async function deleteClip(studentId, clipId) {
  await transaction(['clips','frames'], 'readwrite', async tables => {
    const clip = await request(tables.clips.get(clipId));
    if (clip?.studentId === studentId) await eraseClip(tables, clip);
  });
  changes?.postMessage('clips');
}

export function getClip(studentId, clipId, {thumbnail = false} = {}) {
  return transaction(['clips','frames'], 'readonly', async ({clips,frames}) => {
    const clip = await request(clips.get(clipId));
    if (!clip || clip.studentId !== studentId || Date.now() - clip.end >= expiryMs) return [];
    if (clip.sample) return Array.from({length:thumbnail ? 1 : 4}, (_, i) => '/assets/replay-' + studentId + '-' + i + '.webp');
    const index = frames.index('clip');
    if (thumbnail) {
      const first = await request(index.get(clipId));
      return first ? [first.blob] : [];
    }
    return (await request(index.getAll(clipId))).map(frame => frame.blob);
  });
}
