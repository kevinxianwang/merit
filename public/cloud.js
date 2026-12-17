import { asDate, dayWindow, dateKey } from './domain.js';
import * as local from './storage.js';

async function result(request) {
  const {data,error} = await request;
  if (error) throw new Error(error.message);
  return data;
}

async function allRows(query) {
  const rows = [];
  for (let start = 0; ; start += 500) {
    const page = await result(query().range(start,start + 499));
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

export function cloudStore(client, user) {
  local.useAccount(user.id);
  const changes = new BroadcastChannel('merit-account-' + user.id);
  let parentId;
  return {
    ...local,
    cloud:true,
    email:user.email,
    initialize:async () => {},
    async readSettings() {
      const {people,relations,codes} = await result(client.rpc('merit_family'));
      const accounts = {};
      const roles = [];
      parentId = undefined;
      for (const profile of people) {
        const key = profile.kind === 'parent' ? 'parent' : profile.id;
        if (profile.kind === 'parent') parentId = profile.id;
        accounts[key] = {...profile,code:codes.find(code => code.profile_id === profile.id)?.code};
        if (profile.owner_id === user.id) roles.push(key);
      }
      return {accounts,roles,links:relations.map(link => link.student_id)};
    },
    async readProfile(id,{selected,month,includeCalendar}) {
      const bounds = [dayWindow(dateKey(new Date()),'weekly')];
      if (includeCalendar) {
        bounds.push(dayWindow(selected,'weekly'));
        const first = asDate(month);
        first.setDate(1);
        bounds.push([first.getTime(), new Date(first.getFullYear(),first.getMonth()+1,1).getTime()]);
      }
      const filter = bounds.map(([from,to]) => `and(start_ms.lt.${to},end_ms.gte.${from})`).join(',');
      const [sessions,goals,wallet] = await Promise.all([
        allRows(() => client.from('merit_sessions').select('id,subject,mode,start_ms,end_ms,intervals,points').eq('student_id',id).or(filter).order('id')),
        allRows(() => client.from('merit_goals').select('id,period,subject,target').eq('student_id',id).order('id')),
        result(client.from('merit_wallets').select('points').eq('student_id',id).maybeSingle())
      ]);
      return {
        sessions:sessions.map(s => ({id:s.id,studentId:id,subject:s.subject,mode:s.mode,start:s.start_ms,end:s.end_ms,
          state:'finished',intervals:s.intervals,points:s.points,clipId:null})),
        goals:goals.map(g => ({...g,studentId:id})),clips:[],balance:wallet?.points ?? 0
      };
    },
    purgeExpired:async () => {},
    async saveAccount(role,fields) {
      if (!Object.hasOwn(fields,'name')) return;
      await result(client.from('merit_profiles').update({name:fields.name.trim()}).eq('id',role === 'parent' ? parentId : role).select('id').single());
      changes.postMessage('account-settings');
    },
    async linkCode(role,code) {
      await result(client.rpc('merit_link',{actor:role === 'parent' ? parentId : role,invite:code}));
      changes.postMessage('family-links');
    },
    async setFamilyLink(student,linked) {
      if (linked) throw new Error('Enter a family code to link.');
      await result(client.rpc('merit_unlink',{student,parent:parentId}));
      changes.postMessage('family-links');
      return true;
    },
    async saveGoal(goal,existing) {
      const fields = {subject:goal.subject,period:goal.period,target:goal.target};
      const table = client.from('merit_goals');
      const query = existing ? table.update(fields).eq('id',goal.id).eq('student_id',goal.studentId) :
        table.insert({...fields,id:goal.id,student_id:goal.studentId});
      await result(query.select('id').single());
      changes.postMessage(goal.studentId);
    },
    async removeGoal(student,id) {
      await result(client.from('merit_goals').delete().eq('student_id',student).eq('id',id).select('id').single());
      changes.postMessage(student);
    },
    async finishSession(record) {
      const points = await result(client.rpc('merit_finish',{student:record.studentId,session_id:record.id,
        activity:record.subject,study_mode:record.mode,started:record.start,ended:record.end,segments:record.intervals}));
      await local.clearCompletedTimer(record);
      changes.postMessage(record.studentId);
      return {...record,state:'finished',clipId:null,points};
    },
    subscribe(listener) {
      changes.addEventListener('message',listener);
      local.subscribe(listener);
    },
    async signOut() {
      await result(client.auth.signOut({scope:'local'}));
      location.replace('/');
    }
  };
}
