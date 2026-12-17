import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const destination = fileURLToPath(new URL('../verification/screenshots/',import.meta.url));
const date = new Date('2026-12-17T16:15:00-05:00');
const viewport = {width:1440,height:900};
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.MERIT_CHROME_PATH ?? (existsSync(chrome) ? chrome : undefined);
const server = spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,MERIT_PORT:'0'},stdio:['ignore','pipe','inherit']});
const origin = await new Promise((resolve,reject) => {
  server.once('error',reject);
  server.once('exit',code => reject(new Error('Test server exited (' + code + ')')));
  server.stdout.once('data',data => resolve(String(data).trim().split(' ').at(-1)));
});

const unexpectedRequests = [];
const pageErrors = [];
let browser;
const args = ['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'];
const mobile = { viewport:{width:390,height:844}, isMobile:true, hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36' };

async function context(options = {}) {
  const item = await browser.newContext({viewport,timezoneId:'America/New_York',...options});
  item.on('request',request => {
    const url = request.url();
    if (url.startsWith('http') && (new URL(url).origin !== origin || request.method() !== 'GET')) {
      unexpectedRequests.push(request.method() + ' ' + new URL(url).origin);
    }
  });
  item.on('page',page => {
    page.setDefaultTimeout(7000);
    page.on('pageerror',error => pageErrors.push(error.message));
  });
  return item;
}

async function beginPage(context, {mock = false, mockTime = true, fallback = false} = {}) {
  const page = await context.newPage();
  if (mockTime) await page.clock.install({time:date});
  if (fallback) await page.addInitScript(() => { window.MediaStreamTrackProcessor = undefined; });
  if (mock) await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 370;
    const ctx = canvas.getContext('2d');
    let frame = 0;
    let controller;
    let current;
    window.__cameraCalls = 0;
    window.__denied = false;
    window.__hidden = false;
    window.__quota = false;
    window.__frameQuota = false;
    Object.defineProperty(document,'hidden',{configurable:true,get:() => window.__hidden});
    window.MediaStreamTrackProcessor = class {
      constructor() { this.readable = new ReadableStream({start(c) {controller = c;}}); }
    };
    media.getUserMedia = async constraints => {
      window.__cameraCalls++;
      if (constraints.audio !== false || !constraints.video) throw new Error('Invalid capture constraints');
      if (window.__denied) throw new DOMException('Denied','NotAllowedError');
      const image = new Image();
      const profile = document.body.classList.contains('meadow') ? 'mia' : 'sam';
      image.src = '/assets/replay-' + profile + '-0.webp';
      await image.decode();
      ctx.drawImage(image,0,0,640,370);
      current = canvas.captureStream(1);
      return current;
    };
    window.__emit = () => {
      if (!controller) return;
      frame++;
      ctx.fillStyle = '#23110a';
      ctx.fillRect(622,350,18,20);
      ctx.fillStyle = '#fff';
      ctx.font = '9px sans-serif';
      ctx.fillText(String(frame),622,365);
      controller.enqueue(new VideoFrame(canvas,{timestamp:frame * 100000}));
    };
    window.__failCamera = () => current.getVideoTracks()[0].dispatchEvent(new Event('ended'));
    window.__cameraStopped = () => current?.getTracks().every(track => track.readyState === 'ended');
    window.__setHidden = value => {
      window.__hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function(...args) {
      if (window.__quota && this.name === 'sessions') throw new DOMException('Full','QuotaExceededError');
      return add.apply(this,args);
    };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(...args) {
      if (window.__frameQuota && this.name === 'frames') throw new DOMException('Full','QuotaExceededError');
      return put.apply(this,args);
    };
  });
  await page.goto(origin);
  await page.getByRole('heading',{name:'Sam',exact:true}).waitFor();
  return page;
}

const nav = (page,label) => page.getByRole('navigation').getByRole('link',{name:label,exact:true}).click();
const button = (page,name) => page.getByRole('button',{name,exact:true});
const chooseRole = (page,id) => page.getByLabel('Demo role').selectOption(id);
const requireText = (page, text) => page.getByText(text,{exact:true}).first().waitFor();
const read = (page,id = 'sam') => page.evaluate(async student => (await import('/storage.js')).readProfile(student),id);
const navigateStudy = async page => {
  await nav(page,'Study');
  await page.getByRole('heading',{name:'Study',exact:true}).waitFor();
};
const time = (page, ms) => page.clock.runFor(ms);
const pickTimelapse = async page => {
  await button(page,'Timelapse').click();
  await page.locator('#camera-view').waitFor();
};
const sendFrame = page => page.evaluate(() => window.__emit());
const finish = async page => {
  await button(page,'Finish').click();
  await requireText(page,'Session complete');
};
async function addStudy(page, subject, duration, mode = 'timer') {
  await page.getByLabel('Study subject').selectOption(subject);
  if (mode === 'timelapse' && await page.locator('#camera-view').count() === 0) await pickTimelapse(page);
  await button(page,'Start session').click();
  if (mode === 'timer') {
    await requireText(page,'Active study time');
    await time(page,duration*60_000+210);
  } else {
    await requireText(page,'Recording');
    await sendFrame(page);
    for (let frame = 0; frame < duration*12; frame++) {
      await time(page,5000);
      await sendFrame(page);
    }
  }
  await finish(page);
}

const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const confirm = (page,approve = true) => page.once('dialog', dialog => approve ? dialog.accept() : dialog.dismiss());

async function sharedFlow() {
  const ctx = await context();
  try {
    const page = await beginPage(ctx,{mock:true});
    const original = await read(page);
    await chooseRole(page,'parent');
    await requireText(page,'20 / 60 min');
    await requireText(page,'155 / 300 min');
    await requireText(page,'15 / 90 min');
    await nav(page,'Goals');
    await page.locator('#goal-target').fill('95');
    confirm(page,false);
    await button(page,'Mia').click();
    assert.equal(await page.locator('#goal-target').inputValue(),'95');
    await page.locator('#goal-target').fill('90');
    await button(page,'Save changes').click();
    await requireText(page,'Goal saved.');
    await chooseRole(page,'sam');
    await requireText(page,'15 / 90 min');
    await navigateStudy(page);
    await pickTimelapse(page);
    assert.equal(await page.locator('#elapsed').count(),0);
    await time(page,8000);
    await button(page,'Start session').click();
    await requireText(page,'Recording');
    assert.equal(await page.title(),'● Recording · Merit');
    await sendFrame(page);
    await page.evaluate(() => window.__setHidden(true));
    for (let step = 0; step < 300; step++) {
      await time(page,5000);
      await sendFrame(page);
    }
    await page.evaluate(() => window.__setHidden(false));
    await finish(page);
    await requireText(page,'+25 points');
    const after = await read(page);
    assert.equal(after.balance,original.balance+25);
    assert.equal(after.sessions.length,original.sessions.length+1);
    const added = after.sessions.find(s => !original.sessions.some(old => old.id === s.id));
    assert.equal(added.subject,'Math');
    assert.ok(added.clipId);
    // A retry of the same finished record hits IndexedDB's idempotent finish path.
    await page.evaluate(async session => {
      const storage = await import('/storage.js');
      await Promise.all([storage.finishSession(session),storage.finishSession(session)]);
    },added);
    assert.equal((await read(page)).balance,after.balance);
    await button(page,'Replay clip').click();
    await page.getByRole('dialog').waitFor();
    assert.equal(await button(page,'Play').count(),1);
    await button(page,'Play').click();
    await button(page,'Pause').click();
    await page.getByLabel('Seek replay').fill('5');
    assert.match(await page.locator('output').textContent(),/^6 \//);
    await page.keyboard.press('Escape');
    await button(page,'Back to Home').click();
    await requireText(page,'45 / 60 min');
    await requireText(page,'180 / 300 min');
    await requireText(page,'40 / 90 min');
    await chooseRole(page,'parent');
    await requireText(page,'45 / 60 min');
    assert.equal(await page.locator('.session-row').count(),3);
    const replayButton = page.locator('[data-clip="' + added.id + '"]');
    await replayButton.click();
    await button(page,'Close replay').click();
    assert.equal(await page.locator('[data-date][aria-pressed=true]').getAttribute('data-date'),'2026-12-17');
    await replayButton.click();
    confirm(page);
    await button(page,'Delete clip').click();
    await requireText(page,'Clip unavailable');
    await chooseRole(page,'sam');
    await nav(page,'My Sessions');
    await requireText(page,'Clip unavailable');
    await page.reload();
    await requireText(page,'Clip unavailable');
    assert.equal((await read(page)).balance,original.balance+25);
    await nav(page,'Home');
    await chooseRole(page,'mia');
    await page.getByRole('heading',{name:'Mia',exact:true}).waitFor();
    const mia = await read(page,'mia');
    assert.ok(mia.sessions.every(item => item.studentId === 'mia'));
    assert.ok(mia.goals.every(item => item.studentId === 'mia'));
    assert.notEqual(mia.balance,after.balance);
    console.log('PASS 25-minute Timelapse, goal sync, active desktop background, replay, retry, deletion and student isolation');
  } finally {
    await ctx.close();
  }
}

async function interruptions() {
  const ctx = await context();
  try {
    const page = await beginPage(ctx,{mock:true});
    const baseline = await read(page);
    await navigateStudy(page);
    await page.evaluate(() => {window.__denied = true;});
    await button(page,'Timelapse').click();
    await requireText(page,'Camera permission was denied. Timer only earns points at the same rate.');
    await button(page,'Start session').click();
    await requireText(page,'Active study time');
    await time(page,40_100);
    assert.equal(await page.evaluate(() => window.__cameraCalls),1);
    await page.evaluate(() => window.__setHidden(true));
    await requireText(page,'Study paused when Merit went into the background.');
    await time(page,65_000);
    await page.evaluate(() => window.__setHidden(false));
    assert.equal(await page.locator('#elapsed').textContent(),'00:40');
    await finish(page);
    await requireText(page,'+0 points');
    await button(page,'Back to Home').click();
    await navigateStudy(page);
    await page.evaluate(() => { window.__denied = false; });
    await pickTimelapse(page);
    await button(page,'Start session').click();
    await requireText(page,'Recording');
    await sendFrame(page);
    for (let i=0;i<4;i++) { await time(page,5000); await sendFrame(page); }
    await time(page,15_600);
    await requireText(page,'Camera frames stopped arriving. Study paused at the last fresh frame.');
    assert.equal(await page.locator('#elapsed').textContent(),'00:20');
    assert.ok(await page.evaluate(() => window.__cameraStopped()));
    await page.evaluate(() => {window.__quota = true;});
    await button(page,'Finish').click();
    await requireText(page,'Your session could not be saved. Progress is still here. Free browser storage and retry Finish.');
    await page.evaluate(() => {window.__quota = false;});
    await button(page,'Retry Finish').click();
    await requireText(page,'+1 point');
    assert.equal((await read(page)).balance,baseline.balance+1);

    await button(page,'Back to Home').click();
    await navigateStudy(page);
    await button(page,'Start session').click();
    await requireText(page,'Active study time');
    await time(page,12_000);
    const other = await ctx.newPage();
    await other.goto(origin+'/#study');
    await requireText(other,'This student has a session open in another tab.');
    await nav(page,'Home');
    await navigateStudy(page);
    await requireText(page,'Paused');
    await page.reload();
    await requireText(page,'Study paused after leaving this page or an interruption. Resume when you are ready.');
    assert.equal(await page.locator('#elapsed').textContent(),'00:12');
    await button(page,'Resume').click();
    await requireText(page,'Active study time');
    await time(page,8000);
    await finish(page);
    await button(page,'Back to Home').click();

    await navigateStudy(page);
    await pickTimelapse(page);
    await button(page,'Start session').click();
    await requireText(page,'Recording');
    await sendFrame(page);
    await time(page,5000);
    await sendFrame(page);
    await page.evaluate(() => window.__failCamera());
    await requireText(page,'The camera disconnected. Study paused at the last fresh frame.');
    await button(page,'Resume with Timer only').click();
    await requireText(page,'Active study time');
    await finish(page);
    await button(page,'Back to Home').click();

    await navigateStudy(page);
    await page.evaluate(() => {window.__frameQuota = true;});
    await pickTimelapse(page);
    await button(page,'Start session').click();
    await requireText(page,'Recording');
    await sendFrame(page);
    await requireText(page,'Browser storage is full. Study is paused. Try Timer only or finish to retry saving.');
    await button(page,'Resume with Timer only').click();
    await requireText(page,'Active study time');
    await finish(page);
    console.log('PASS permission denial, hidden timer, carryover, frame gaps, quota retry, reload, cross-tab lock and camera loss');
  } finally {
    await ctx.close();
  }
}

async function goalAndCalendar() {
  const ctx = await context();
  try {
    const page = await beginPage(ctx);
    const balance = (await read(page)).balance;
    await chooseRole(page,'parent');
    await nav(page,'Goals');
    await page.locator('#goal-target').fill('0');
    await button(page,'Save changes').click();
    assert.equal(await page.locator('#goal-target').evaluate(input => input.validationMessage),'Enter a positive whole number of minutes.');
    await page.locator('#goal-target').fill('20');
    await button(page,'Save changes').click();
    await requireText(page,'Goal saved.');
    await chooseRole(page,'sam');
    await requireText(page,'15 / 20 min');
    assert.equal((await read(page)).balance,balance);
    await chooseRole(page,'parent');
    await nav(page,'Goals');
    await page.getByRole('button',{name:/Daily study/}).click();
    await page.locator('#goal-target').fill('10');
    await button(page,'Save changes').click();
    await requireText(page,'Goal saved.');
    await nav(page,'Dashboard');
    await page.getByRole('button',{name:/Thursday, December 17, 2026, 20 study minutes, daily goals met/}).waitFor();
    await page.locator('[data-date="2026-12-18"]').click();
    await requireText(page,'No sessions on this day');
    await button(page,'Previous month').click();
    await requireText(page,'November 2026');
    await button(page,'Next month').click();
    await button(page,'Mia').click();
    await requireText(page,'30 / 45 min');
    await button(page,'Sam').click();
    await requireText(page,'No sessions on this day');
    await nav(page,'Goals');
    for (const label of [/Daily study/,/Weekly study/,/Weekly math/]) {
      await page.getByRole('button',{name:label}).click();
      confirm(page);
      await button(page,'Remove goal').click();
      await requireText(page,'Goal removed.');
    }
    await requireText(page,'No active goals for Sam.');
    await nav(page,'Dashboard');
    await button(page,'Add goal').click();
    await page.locator('#goal-target').fill('75');
    await page.getByLabel('Subject',{exact:true}).selectOption('Reading');
    await page.getByLabel('Weekly',{exact:true}).check();
    await button(page,'Save goal').click();
    await requireText(page,'Goal saved.');
    await chooseRole(page,'sam');
    await requireText(page,'95 / 75 min');

    await page.getByRole('button',{name:'About this demo'}).click();
    confirm(page);
    await button(page,'Reset demo').click();
    await requireText(page,'Demo reset.');
    await requireText(page,'15 / 90 min');
    console.log('PASS goal validation, add/edit/remove, reached and empty dates, month navigation, child date isolation and demo reset');
  } finally {
    await ctx.close();
  }
}

async function repeatSubjects() {
  const ctx = await context();
  try {
    const page = await beginPage(ctx);
    // Isolate the fresh three-session example from the main demo's baseline.
    await page.evaluate(async () => {
      const db = await new Promise(resolve => {
        const opening = indexedDB.open('merit-local-v1');
        opening.onsuccess = () => resolve(opening.result);
      });
      await new Promise(resolve => {
        const tx = db.transaction(['sessions','credits','clips'],'readwrite');
        for (const name of ['sessions','credits','clips']) tx.objectStore(name).clear();
        tx.oncomplete = resolve;
      });
      db.close();
    });
    await page.reload();
    for (const [subject,duration] of [['Math',10],['Reading',10],['Math',15]]) {
      await navigateStudy(page);
      await addStudy(page,subject,duration);
      await button(page,'Back to Home').click();
    }
    await requireText(page,'35 / 60 min');
    await requireText(page,'25 / 90 min');
    assert.equal((await read(page)).balance,35);
    await nav(page,'My Sessions');
    await requireText(page,'Thursday, Dec 17');
    assert.deepEqual(await page.locator('.session-subject strong').allTextContents(),['Math','Reading','Math']);
    await chooseRole(page,'parent');
    await requireText(page,'35 / 60 min');
    assert.deepEqual(await page.locator('.session-number').allTextContents(),['15 min','10 min','10 min']);
    console.log('PASS distinct same-subject rows, daily and math totals, and ledger balance');
  } finally {
    await ctx.close();
  }
}

async function offlineAndExpiry() {
  const ctx = await context();
  try {
    const page = await beginPage(ctx,{mock:true});
    await navigateStudy(page);
    await addStudy(page,'Math',1,'timelapse');
    const session = (await read(page)).sessions.find(item => item.clipId === item.id);
    assert.ok(session, 'Expected a captured clip');
    await nav(page,'My Sessions');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload();
    await page.getByRole('heading',{name:'My Sessions',exact:true}).waitFor();
    const clip = page.locator('[data-clip="' + session.id + '"]');
    await clip.click();
    await requireText(page,'Silent replay · Stored on this device');
    await button(page,'Play').click();
    await button(page,'Pause').waitFor();
    await button(page,'Close replay').click();
    await ctx.setOffline(false);
    await page.clock.setSystemTime(new Date('2026-12-25T16:15:00-05:00'));
    // Opening playback rechecks expiry even while the calendar still shows an old view.
    await clip.click();
    await requireText(page,'This clip is unavailable or has expired.');
    await requireText(page,'Clip unavailable');
    assert.equal((await read(page)).clips.length,0);
    await page.reload();
    const persisted = await read(page);
    assert.ok(persisted.sessions.length > 0);
    assert.ok(persisted.balance > 0);
    await chooseRole(page,'parent');
    await page.getByRole('heading',{name:'Custom goals'}).waitFor();
    await page.locator('[data-date="2026-12-17"]').click();
    await requireText(page,'Clip unavailable');
    console.log('PASS offline return and replay of captured frames, expiry in both roles, and preserved ledger');
  } finally {
    await ctx.close();
  }
}

async function mobileChecks() {
  const ctx = await context(mobile);
  try {
    const page = await beginPage(ctx,{mock:true});
    await navigateStudy(page);
    await page.screenshot({path:destination+'390-student-study.png',fullPage:true});
    await pickTimelapse(page);
    await button(page,'Start session').click();
    await requireText(page,'Recording');
    await sendFrame(page);
    await time(page,5000);
    await sendFrame(page);
    await page.evaluate(() => window.__setHidden(true));
    await requireText(page,'Study paused when Merit went into the background.');
    await time(page,60_000);
    await page.evaluate(() => window.__setHidden(false));
    assert.equal(await page.locator('#elapsed').textContent(),'00:05');
    assert.ok(await page.evaluate(() => window.__cameraStopped()));
    await finish(page);
    assert.ok(await noOverflow(page));
    await chooseRole(page,'parent');
    await page.getByRole('heading',{name:'Custom goals'}).waitFor();
    const calendar = await page.locator('.calendar').boundingBox();
    const list = await page.locator('.session-list').boundingBox();
    assert.ok(calendar.y + calendar.height <= list.y);
    await page.screenshot({path:destination+'390-parent-dashboard.png',fullPage:true});
    await nav(page,'Goals');
    const goals = await page.locator('.goal-list').boundingBox();
    const editor = await page.locator('.goal-editor').boundingBox();
    assert.ok(goals.y + goals.height <= editor.y);
    assert.ok(await noOverflow(page));
    await page.screenshot({path:destination+'390-parent-goals.png',fullPage:true});
    await page.evaluate(() => { document.documentElement.style.fontSize = '20px'; });
    assert.ok(await noOverflow(page));
    console.log('PASS emulated 390 px layout, enlarged base text and mobile Timelapse visibility pause');
  } finally {
    await ctx.close();
  }
}

async function fixedLayout() {
  const ctx = await context();
  try {
    const page = await beginPage(ctx,{mock:true});
    await page.evaluate(async () => {
      const db = await new Promise(resolve => {
        const opening = indexedDB.open('merit-local-v1');
        opening.onsuccess = () => resolve(opening.result);
      });
      await new Promise(resolve => {
        const tx = db.transaction(['sessions','goals'],'readwrite');
        const sessions = tx.objectStore('sessions');
        for (let i = 0; i < 14; i++) {
          const start = Date.now() - (i + 25) * 60000;
          sessions.add({id:'layout-session-' + i,studentId:'sam',subject:'Math',start,end:start+60000,
            intervals:[[start,start+60000]],mode:'timelapse',state:'finished',clipId:'sample-sam',points:0});
        }
        const goals = tx.objectStore('goals');
        for (let i = 0; i < 4; i++) goals.add({id:'layout-goal-' + i,studentId:'sam',period:'weekly',subject:'Science',target:100+i});
        tx.oncomplete = resolve;
      });
      db.close();
    });
    await page.reload();
    await page.locator('.home').waitFor();

    async function checkLayout(view) {
      const violations = await page.evaluate(() => {
        const issues = [];
        const {clientWidth,clientHeight,scrollWidth,scrollHeight} = document.documentElement;
        if (scrollWidth > clientWidth + 1 || scrollHeight > clientHeight + 1) issues.push('document can scroll');
        const sections = document.querySelectorAll('#app button, #app select, #app input[type=text], #app .goal-meter, #app .calendar, #app .day-header, #app .study-wallet, #app .goal-editor');
        for (const element of sections) {
          if (element.closest('.rows') || !element.getClientRects().length) continue;
          const {left,right,top,bottom} = element.getBoundingClientRect();
          if (left < -1 || right > clientWidth + 1 || top < -1 || bottom > clientHeight + 1) {
            issues.push((element.id || element.textContent.trim().slice(0,30) || element.className) + ' outside viewport');
          }
        }
        if (document.querySelector('.rows')?.clientHeight < 35) issues.push('session list too short');
        return issues;
      });
      if (violations.length) {
        const layout = await page.evaluate(() => Object.fromEntries(
          ['.topbar','#main','.custom-goals','.session-layout','.calendar','.session-list','.day-header','.rows'].map(selector => {
            const rect = document.querySelector(selector)?.getBoundingClientRect();
            return [selector, rect && [Math.round(rect.y),Math.round(rect.height)]];
          })
        ));
        assert.fail(view + ' at ' + JSON.stringify(page.viewportSize()) + ': ' + violations.join(', ') + ' ' + JSON.stringify(layout));
      }
    }

    async function checkDropdown(id) {
      const geometry = await page.locator(id).evaluate(select => {
        const menu = select.getBoundingClientRect();
        const arrow = select.parentElement.querySelector('.select-chevron svg').getBoundingClientRect();
        const css = getComputedStyle(select);
        return {nativeAppearance:css.appearance, right:menu.right-arrow.right,
          center:Math.abs((menu.top+menu.bottom-arrow.top-arrow.bottom)/2), padding:parseFloat(css.paddingRight)};
      });
      assert.equal(geometry.nativeAppearance,'none');
      assert.ok(geometry.right >= 10 && geometry.center < 1 && geometry.padding >= geometry.right + 18,JSON.stringify(geometry));
    }

    for (const [width,height] of [[1440,900],[1512,690],[1280,720],[390,844],[375,667],[320,568],[844,390]]) {
      await page.setViewportSize({width,height});
      await nav(page,'Home');
      await page.locator('.home').waitFor();
      await checkLayout('Home');
      await checkDropdown('#demo-role');
      await button(page,'Next goals').click();
      await requireText(page,'2 / 3');
      await button(page,'Previous goals').click();

      await navigateStudy(page);
      await checkLayout('Study');
      const spacing = await page.locator('.timer-stage').evaluate(stage => {
        const panel = stage.getBoundingClientRect();
        const [icon, clock, status] = [...stage.querySelector('.stage-readout').children]
          .map(element => element.getBoundingClientRect());
        return {
          top:icon.top - panel.top,
          bottom:panel.bottom - status.bottom,
          between:[clock.top - icon.bottom, status.top - clock.bottom],
          sides:[clock.left - panel.left, panel.right - clock.right]
        };
      });
      assert.ok(Math.min(spacing.top,spacing.bottom) >= 12 && Math.abs(spacing.top-spacing.bottom) < 2 &&
        spacing.between.every(gap => gap >= 4) && spacing.sides.every(gap => gap >= 12),
      'Study timer spacing at ' + width + ' × ' + height + ': ' + JSON.stringify(spacing));
      await checkDropdown('#study-subject');
      await page.getByLabel('Study subject').selectOption('Reading');
      await pickTimelapse(page);
      const top = await page.locator('#study-subject').boundingBox();
      const mode = await page.locator('.mode-toggle').boundingBox();
      assert.ok(Math.abs(top.y-mode.y)<1 && Math.abs(top.height-mode.height)<1);
      await checkLayout('Study preview');

      await nav(page,'My Sessions');
      await page.locator('.student-sessions').waitFor();
      await checkLayout('My Sessions');
      const rows = page.locator('.rows');
      assert.ok(await rows.evaluate(node => node.scrollHeight > node.clientHeight));
      await rows.focus();
      await page.keyboard.press('PageDown');
      await page.waitForFunction(() => document.querySelector('.rows').scrollTop > 0);
      assert.equal(await page.evaluate(() => window.scrollY),0);

      await chooseRole(page,'parent');
      await page.locator('.dashboard').waitFor();
      await checkLayout('Parent Dashboard');
      await button(page,'Next goals').click();
      await requireText(page,'2 / 3');
      await checkLayout('Paginated Parent Dashboard');
      assert.ok(await page.locator('.rows').evaluate(node => node.scrollHeight > node.clientHeight));
      await nav(page,'Goals');
      await page.locator('.parent-goals').waitFor();
      await checkLayout('Parent Goals');
      const next = button(page,'Next goals');
      await next.click();
      await requireText(page,'2 / 3');
      await page.locator('.goal-row').first().click();
      await checkDropdown('#goal-subject');
      await checkLayout('Goal editor');
      await button(page,'Cancel').click();
      await chooseRole(page,'sam');
      await page.locator('.home').waitFor();
    }
    console.log('PASS fixed views, centered Study timer spacing, dropdowns, goal pagination and scrolling confined to day sessions');
  } finally {
    await ctx.close();
  }
}

async function captureScreenshots() {
  const ctx = await context();
  try {
    const page = await beginPage(ctx,{mock:true});
    const shot = async name => {
      await page.waitForFunction(() => Array.from(document.images).every(image => !image.hasAttribute('src') || image.complete && image.naturalWidth > 0));
      assert.ok(await noOverflow(page), name + ' has horizontal overflow');
      const ratios = await page.locator('.button.primary').evaluateAll(buttons => {
        function luminance(color) {
          const [r,g,b] = color.match(/[\d.]+/g).slice(0,3).map(channel => Number(channel)/255)
            .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
          return .2126*r + .7152*g + .0722*b;
        }
        return buttons.map(button => {
          const css = getComputedStyle(button);
          const [dark,light] = [luminance(css.color),luminance(css.backgroundColor)].sort((a,b) => a-b);
          return (light+.05)/(dark+.05);
        });
      });
      assert.ok(ratios.every(ratio => ratio >= 4.5), name + ' primary button contrast');
      await page.screenshot({path:destination+name+'.png',fullPage:true});
    };
    for (const [name,id] of [['twilight','sam'],['flower-meadow','mia']]) {
      if (id !== 'sam') await chooseRole(page,id);
      await page.getByRole('heading',{name:id === 'sam' ? 'Sam' : 'Mia',exact:true}).waitFor();
      await shot(name+'-home');
      await navigateStudy(page);
      await pickTimelapse(page);
      await page.waitForFunction(() => document.querySelector('#camera-view')?.readyState >= 2);
      await shot(name+'-study');
      await addStudy(page,'Math',10,'timelapse');
      if (id === 'mia') {
        await button(page,'Back to Home').click();
        await navigateStudy(page);
        await addStudy(page,'Science',12);
      }
      await nav(page,'My Sessions');
      await page.getByRole('heading',{name:'My Sessions',exact:true}).waitFor();
      await shot(name+'-my-sessions');
    }
    await chooseRole(page,'parent');
    await requireText(page,'30 / 60 min');
    await shot('parent-dashboard');
    await nav(page,'Goals');
    await page.getByRole('heading',{name:'Sam’s goals'}).waitFor();
    await shot('parent-goals');
    console.log('PASS eight 1440 px reference screenshots captured');
  } finally {
    await ctx.close();
  }
}

async function nativeCamera(fallback = false) {
  const ctx = await context({permissions:['camera']});
  try {
    const page = await beginPage(ctx,{mockTime:false,fallback});
    await navigateStudy(page);
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => document.activeElement?.id === 'study-subject'));
    await pickTimelapse(page);
    await page.waitForFunction(() => document.querySelector('#camera-view')?.readyState >= 2);
    await button(page,'Start session').click();
    await requireText(page,'Recording');
    const freshFrames = async minimum => {
      const db = await new Promise(resolve => {
        const request = indexedDB.open('merit-local-v1');
        request.onsuccess = () => resolve(request.result);
      });
      const details = await new Promise(resolve => {
        const tx = db.transaction(['active','frames']);
        const request = tx.objectStore('active').get('sam');
        request.onsuccess = () => {
          if (!request.result) { resolve(null); return; }
          const count = tx.objectStore('frames').index('clip').count(request.result.id);
          count.onsuccess = () => resolve({id:request.result.id,count:count.result});
        };
      });
      db.close();
      return details?.count >= minimum ? details : false;
    };
    const waitForFrames = async minimum => {
      const deadline = Date.now() + 8500;
      do {
        const active = await page.evaluate(freshFrames,minimum);
        if (active) return active;
        await wait(125);
      } while (Date.now() < deadline);
      throw new Error('Timed out waiting for ' + minimum + ' saved frame(s) in the active session.');
    };
    const active = await waitForFrames(1);
    if (!fallback) {
      const secondTab = await ctx.newPage();
      await secondTab.goto(origin);
      await secondTab.bringToFront();
      const backgrounded = await page.evaluate(() => document.hidden);
      await waitForFrames(2);
      assert.equal(await page.title(),'● Recording · Merit');
      await page.bringToFront();
      await secondTab.close();
      console.log('PASS desktop Chrome tab switch and continued capture (document hidden: ' + backgrounded + ')');
    }
    await finish(page);
    const recorded = await read(page);
    const cameraSession = recorded.sessions.find(session => session.id === active.id);
    assert.ok(cameraSession?.clipId, 'Native capture must persist a playable clip for the new session. ' +
      JSON.stringify({active,cameraSession,sessionIds:recorded.sessions.map(item => item.id), clipIds:recorded.clips.map(item => item.id)}));
    assert.ok(recorded.clips.some(clip => clip.id === cameraSession.clipId));
    await button(page,'Replay clip').click();
    await requireText(page,'Silent replay · Stored on this device');
    console.log('PASS desktop Chrome camera with fake hardware via ' + (fallback ? 'the video frame callback fallback' : 'the native track processor'));
  } finally {
    await ctx.close();
  }
}

try {
  await mkdir(destination,{recursive:true});
  browser = await chromium.launch({executablePath,args,headless:true});
  console.log('Chromium engine ' + browser.version() + ' on ' + process.platform);
  const checks = {captureScreenshots,sharedFlow,interruptions,goalAndCalendar,repeatSubjects,offlineAndExpiry,mobileChecks,fixedLayout,nativeCamera,nativeFallback:() => nativeCamera(true)};
  const failures = [];
  for (const [name,check] of Object.entries(checks)) {
    if (process.env.MERIT_BROWSER_CASE && process.env.MERIT_BROWSER_CASE !== name) continue;
    try { await check(); }
    catch (error) {
      failures.push(name);
      console.error('FAIL ' + name + '\n' + error.stack);
    }
  }
  assert.deepEqual(unexpectedRequests,[],'Camera media and app data must never leave localhost.');
  assert.deepEqual(pageErrors,[],'Browser surfaced uncaught exceptions.');
  assert.deepEqual(failures,[],'Browser checks failed.');
} finally {
  await browser?.close();
  server.kill();
}
