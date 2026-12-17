import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {chromium} from 'playwright';
import {projectUrl} from '../public/config.js';

const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth;
  create table auth.users(id uuid primary key);
  create table auth.identities(user_id uuid,provider text,identity_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth to authenticated;`);
for (const file of (await readdir('supabase/migrations')).sort()) await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
async function identity(email) {
  const id = randomUUID();
  await db.query('insert into auth.users values($1)',[id]);
  await db.query("insert into auth.identities values($1,'google',$2)",[id,JSON.stringify({email,email_verified:true})]);
  return {id,email};
}
function as(user,query,params=[]) {
  return db.transaction(async tx => {
    await tx.exec('set local role authenticated');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user.id]);
    return (await tx.query(query,params)).rows;
  });
}
const demo = await identity('kevwangassistant@gmail.com');
const parent = await identity('parent@example.invalid');
const student = await identity('student@example.invalid');
const outsider = await identity('another@example.invalid');
const family = async user => (await as(user,'select public.merit_family() as family'))[0].family;
await as(demo,'select public.merit_enroll()');
await as(demo,"select public.merit_enroll('parent','Ignored','meadow')");
const sample = await family(demo);
assert.deepEqual(sample.people.map(p => p.name).sort(),['Demo Parent','Mia','Sam']);
assert.equal(sample.relations.length,2);
assert.equal((await family(outsider)).people.length,0);
await as(outsider,"select public.merit_enroll('parent','Another parent','twilight')");
await as(parent,"select public.merit_enroll('parent','Alex','twilight')");
const parentId = (await family(parent)).people[0].id;
await assert.rejects(as(parent,'select public.merit_link($1,$2)',[parentId,sample.codes[0].code]));
assert.equal((await as(parent,'select * from merit_sessions')).length,0);
console.log('PASS PostgreSQL migration, verified demo provisioning, idempotence and family isolation');

const server = spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,MERIT_PORT:'0',MERIT_TEST_FIXTURE:''},stdio:['ignore','pipe','inherit']});
const origin = await new Promise((resolve,reject) => {
  server.stdout.once('data',data => resolve(String(data).trim().split(' ').at(-1)));
  server.once('exit',code => reject(Error('Server exited '+code)));
});
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let browser;
const errors = [];
// Use the real SDK, app and PostgreSQL policies. Substitute the external OAuth provider and HTTP transport.
async function visit(user) {
  const context = await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror',e => errors.push(e.message));
  await context.route(projectUrl+'/**',async route => {
    const req = route.request();
    const url = new URL(req.url());
    const tail = url.pathname.split('/').at(-1);
    const payload = req.postDataJSON();
    let data;
    try {
      if (req.method()==='OPTIONS') return route.fulfill({status:204});
      if (tail==='authorize') {
        assert.equal(url.searchParams.get('provider'),'google');
        assert.ok(url.searchParams.get('code_challenge'));
        return route.fulfill({status:302,headers:{location:origin+'/?code=test-code'}});
      }
      if (tail==='token') {
        assert.equal(payload.auth_code,'test-code');
        assert.ok(payload.code_verifier);
        const encode = val => Buffer.from(JSON.stringify(val)).toString('base64url');
        const token = [encode({alg:'HS256'}),encode({sub:user.id,exp:Math.floor(Date.now()/1000)+3600}),'aaaa'].join('.');
        data = {access_token:token,token_type:'bearer',expires_in:3600,refresh_token:'fixture-refresh',user};
      } else if (tail==='logout') return route.fulfill({status:204});
      else if (tail==='user') data=user;
      else if (tail==='merit_enroll') {
        const p = payload ?? {};
        await as(user,'select merit_enroll($1,$2,$3)',[p.account_kind??null,p.display_name??null,p.student_theme??'twilight']); data=null;
      } else if (tail==='merit_family') data=await family(user);
      else if (tail==='merit_finish') {
        const p=payload;
        data=(await as(user,'select merit_finish($1,$2,$3,$4,$5,$6,$7) as points',[p.student,p.session_id,p.activity,p.study_mode,p.started,p.ended,JSON.stringify(p.segments)]))[0].points;
      } else if (tail==='merit_link') {
        await as(user,'select merit_link($1,$2)',[payload.actor,payload.invite]); data=null;
      } else if (tail==='merit_unlink') {
        await as(user,'select merit_unlink($1,$2)',[payload.student,payload.parent]); data=null;
      } else {
        const id=url.searchParams.get('student_id')?.slice(3);
        const item=url.searchParams.get('id')?.slice(3);
        if (tail==='merit_goals' && req.method()==='POST') {
          const p=payload;
          data=(await as(user,'insert into merit_goals(student_id,id,subject,period,target) values($1,$2,$3,$4,$5) returning id',[p.student_id,p.id,p.subject,p.period,p.target]))[0];
        } else if (tail==='merit_profiles' && req.method()==='PATCH') {
          data=(await as(user,'update merit_profiles set name=$1 where id=$2 returning id',[payload.name,item]))[0];
        } else if (tail==='merit_sessions') {
          assert.ok(url.searchParams.get('or')?.includes('and(start_ms.lt.'));
          data=await as(user,'select * from merit_sessions where student_id=$1',[id]);
        } else if (tail==='merit_goals') data=await as(user,'select * from merit_goals where student_id=$1',[id]);
        else if (tail==='merit_wallets') data=await as(user,'select points from merit_wallets where student_id=$1',[id]);
        else throw Error('Unexpected request '+req.method()+' '+tail);
      }
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    } catch(error) {
      errors.push(tail+': '+error.message);
      await route.fulfill({status:400,json:{message:error.message}});
    }
  });
  await page.goto(origin);
  return page;
}
const shot = (page,name) => page.screenshot({path:'verification/screenshots/cloud-'+name+'.png'});
async function fits(page) {
  assert.ok(await page.evaluate(() => {
    const elements=[...document.querySelectorAll('main h1,.auth-card,.auth-form input,main [data-sign-out],.family-code,header nav a,.study-setup,.settings-link')];
    return elements.every(el => {const box=el.getBoundingClientRect();return box.left>=-1 && box.right<=innerWidth+1;});
  }),'Visible controls should fit the viewport');
}
const signIn = p => p.getByRole('button',{name:'Continue with Google'}).click();
const settings = p => p.getByRole('link',{name:'Settings',exact:true}).click();
try {
  browser = await chromium.launch({executablePath:process.env.MERIT_CHROME_PATH ?? (existsSync(chrome)?chrome:undefined)});
  const page = await visit(student);
  for (const [width,height] of [[1440,900],[390,844],[320,568]]) {
    await page.setViewportSize({width,height});
    await page.locator('#google-sign-in').waitFor();
    await fits(page);
    await shot(page,'signin-'+width);
  }
  await signIn(page);
  await page.getByRole('heading',{name:'Create your profile'}).waitFor();
  await page.getByLabel('Display name').fill('June');
  await page.getByLabel('Study theme').selectOption('meadow');
  await fits(page);
  await shot(page,'onboard-320');
  await page.getByRole('button',{name:'Create account'}).click();
  await page.getByRole('heading',{name:'June'}).waitFor();
  assert.equal(await page.locator('#demo-role').count(),0);
  await page.getByRole('button',{name:'Start Studying'}).click();
  assert.equal(await page.locator('[data-mode],video').count(),0);
  await page.getByRole('button',{name:'Start session'}).click();
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  await page.getByRole('button',{name:'Finish',exact:true}).click();
  await page.getByRole('heading',{name:'Session complete'}).waitFor();
  await settings(page);
  const invite=await page.locator('#family-code').textContent();
  const parentPage=await visit(parent);
  await signIn(parentPage);
  await settings(parentPage);
  await parentPage.getByLabel('Student code',{exact:true}).fill(invite);
  await parentPage.getByRole('button',{name:'Link to student'}).click();
  await parentPage.getByRole('button',{name:'Unlink June'}).waitFor();
  const sid=(await family(student)).people.find(p=>p.kind==='student').id;
  assert.equal((await as(parent,'select * from merit_sessions')).length,1);
  assert.equal((await as(outsider,'select * from merit_sessions')).length,0);
  const timestamp=Date.now()-100000;
  const record=randomUUID();
  const args=[sid,record,'Math','timer',timestamp,timestamp+62000,JSON.stringify([[timestamp,timestamp+62000]])];
  const finish='select merit_finish($1,$2,$3,$4,$5,$6,$7) as points';
  await as(student,finish,args);
  await as(student,finish,args);
  assert.equal((await as(student,'select points from merit_wallets'))[0].points,1);
  await assert.rejects(as(parent,finish,args));
  await assert.rejects(as(student,finish,[sid,randomUUID(),'Math','timelapse',...args.slice(4)]));
  const goal=randomUUID();
  await as(parent,"insert into merit_goals values($1,$2,'daily','Math',30)",[sid,goal]);
  assert.equal((await as(student,'select * from merit_goals')).length,1);
  assert.equal((await as(outsider,'select * from merit_goals')).length,0);
  await page.reload();
  await page.getByRole('button',{name:'Unlink Alex'}).waitFor();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.locator('#google-sign-in').waitFor();
  console.log('PASS Google PKCE transport fixture, normal onboarding, timer finish, retry, wallet, linking and sign-out');
  const demoPage=await visit(demo);
  await signIn(demoPage);
  await demoPage.getByRole('heading',{name:'Sam',exact:true}).waitFor();
  for (const [width,height] of [[1440,900],[390,844],[320,568],[844,390]]) {
    await demoPage.setViewportSize({width,height});
    for (const label of ['Sam','Mia','Parent']) {
      await demoPage.locator('#demo-role').selectOption({label});
      await demoPage.waitForFunction(label => document.body.className===({Sam:'twilight',Mia:'meadow',Parent:'parent'})[label],label);
      await settings(demoPage);
      await demoPage.getByRole('button',{name:'Sign out',exact:true}).waitFor();
      await fits(demoPage);
      if(width!==844) await shot(demoPage,label.toLowerCase()+'-settings-'+width);
      if (label!=='Parent') {
        await demoPage.getByRole('link',{name:'Study',exact:true}).click();
        await demoPage.getByRole('button',{name:'Start session'}).waitFor();
        assert.equal(await demoPage.locator('[data-mode],video').count(),0);
        await fits(demoPage);
        const gap=await demoPage.evaluate(() => document.querySelector('[data-action="start"]').getBoundingClientRect().top-document.querySelector('.study-setup').getBoundingClientRect().bottom);
        assert.ok(gap>=7,'Space between subject and Start session');
        if(width!==844) await shot(demoPage,label.toLowerCase()+'-timer-'+width);
        await demoPage.getByRole('link',{name:'Sessions',exact:true}).click();
        await fits(demoPage);
      } else {
        await demoPage.getByRole('link',{name:'Dashboard',exact:true}).click();
        await demoPage.getByRole('button',{name:'Mia',exact:true}).click();
        await fits(demoPage);
      }
    }
  }
  await demoPage.reload();
  await demoPage.getByRole('link',{name:'Goals',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS three owned demo profiles, reload, desktop and responsive settings and timer screens');
} finally {
  await browser?.close();
  server.kill();
  await db.close();
}
