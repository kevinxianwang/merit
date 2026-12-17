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
const layoutViewports = [[1440,900],[1512,690],[1280,720],[390,844],[390,756],[375,667],[320,844],[320,568],[844,390]];
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.MERIT_CHROME_PATH ?? (existsSync(chrome) ? chrome : undefined);
const server = spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,MERIT_PORT:'0',MERIT_TEST_FIXTURE:'1'},stdio:['ignore','pipe','inherit']});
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
const settings = page => page.getByRole('banner').getByRole('link',{name:'Settings',exact:true});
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

async function checkSettingsPosition(page) {
  const geometry = await settings(page).evaluate(link => {
    const box = link.getBoundingClientRect();
    const brand = link.closest('header').querySelector('.brand').getBoundingClientRect();
    const info = link.previousElementSibling.getBoundingClientRect();
    return {width:box.width,height:box.height,clearance:box.left - Math.max(brand.right,info.right),
      right:innerWidth - box.right,top:Math.abs(box.top - brand.top)};
  });
  const {width,height,clearance,right,top} = geometry;
  assert.ok(width >= 44 && height >= 44 && clearance >= 0 && right >= 0 && right <= 60 && top <= 8,
    'Settings position at ' + JSON.stringify(page.viewportSize()) + ': ' + JSON.stringify(geometry));
  assert.equal((await settings(page).textContent()).trim(),'');
  assert.ok(await settings(page).locator('svg').isVisible());
}

async function checkArtwork(page, scenery, child) {
  const artwork = await page.locator('.student-main').evaluate(async main => {
    const pose = main.querySelector('.characters .child');
    const backdrop = getComputedStyle(main,'::before');
    const background = new Image();
    background.src = /url\("(.+)"\)/.exec(backdrop.backgroundImage)[1];
    await Promise.all([background.decode(),pose.decode()]);
    const [artWidth,artHeight] = backdrop.backgroundSize.split(' ').map(parseFloat);
    const {width,height} = main.getBoundingClientRect();
    const covered = artWidth >= width - 1 && artHeight >= height - 1;
    return {background:new URL(background.src).pathname, child:new URL(pose.currentSrc).pathname,
      visible:pose.getBoundingClientRect().height > 0, covered};
  });
  assert.deepEqual(artwork,{background:'/assets/' + scenery + '.webp', child:'/assets/' + child + '.webp', visible:true, covered:true});
}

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
    await nav(page,'Sessions');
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

async function customGoals() {
  const ctx = await context();
  try {
    const page = await beginPage(ctx);
    const activity = 'Piano & violin practice';
    await chooseRole(page,'parent');
    await nav(page,'Goals');
    await button(page,'Add goal').click();
    const select = page.getByLabel('Goal',{exact:true});
    const name = page.getByRole('textbox',{name:'Goal name'});
    assert.equal(await name.count(),0);
    await select.selectOption('Other');
    await name.fill('   ');
    await button(page,'Save goal').click();
    assert.equal(await name.evaluate(el => el.validationMessage),'Enter a goal name.');
    await name.fill('  ' + activity + '  ');
    await select.selectOption('Math');
    assert.equal(await name.count(),0);
    await select.selectOption('Other');
    assert.equal((await name.inputValue()).trim(),activity);
    await requireText(page,'30 minutes of ' + activity + ' each day');
    for (const [width,height] of [[1440,900],[390,844],[320,568],[844,390]]) {
      await page.setViewportSize({width,height});
      await select.focus();
      await page.keyboard.press('Tab');
      assert.ok(await name.evaluate(el => el.matches(':focus-visible')));
      const field = await name.boundingBox();
      const footer = await button(page,'Cancel').boundingBox();
      assert.ok(field.height >= 44 && footer.y + footer.height <= height && await noOverflow(page),
        'Custom field and actions at ' + width + ' × ' + height + ' ' + JSON.stringify({field,footer}));
    }
    await page.setViewportSize(viewport);
    await button(page,'Save goal').click();
    await requireText(page,'Goal saved.');
    await page.reload();
    const row = page.locator('.goal-row').filter({hasText:activity});
    await row.click();
    assert.equal(await select.inputValue(),'Other');
    assert.equal(await name.inputValue(),activity);
    await name.fill('Chores');
    await button(page,'Cancel').click();
    await row.click();
    assert.equal(await name.inputValue(),activity);
    await nav(page,'Dashboard');
    await page.locator('.dashboard').waitFor();
    await requireText(page,'Daily ' + activity);
    await chooseRole(page,'mia');
    await navigateStudy(page);
    assert.equal(await page.getByLabel('Study subject').getByRole('option',{name:activity}).count(),0);
    await chooseRole(page,'sam');
    await navigateStudy(page);
    await addStudy(page,activity,1);
    await nav(page,'Home');
    await requireText(page,activity + ' today');
    await requireText(page,'1 / 30 min');
    await chooseRole(page,'parent');
    await nav(page,'Goals');
    await row.click();
    await select.selectOption('Science');
    await button(page,'Save changes').click();
    await requireText(page,'Goal saved.');
    assert.equal(await row.count(),0);
    console.log('PASS custom goal validation, responsive editing, reload, cancellation, student isolation and matching session credit');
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
    await page.getByLabel('Goal',{exact:true}).selectOption('Reading');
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

async function familySettings() {
  const ctx = await context();
  const phone = await context(mobile);
  const shot = (page,name) => page.screenshot({path:destination + name + '.png'});
  const family = (page,id) => page.locator(`.settings-main[data-account="${id}"]`);
  const code = page => page.locator('#family-code').textContent();
  const selectStudent = (page,name) => page.getByRole('group',{name:'Select student'}).getByRole('button',{name,exact:true});
  const checkAccount = async (page,username,password) => {
    await requireText(page,username);
    const field = page.getByLabel('Demo password',{exact:true});
    assert.equal(await field.getAttribute('type'),'password');
    await button(page,'Show password').click();
    await page.locator('#demo-password[type="text"]').waitFor();
    assert.equal(await field.inputValue(),password);
    await button(page,'Hide password').click();
    await page.locator('#demo-password[type="password"]').waitFor();
  };

  try {
    const page = await beginPage(ctx);
    const history = await read(page);
    await checkSettingsPosition(page);
    await settings(page).press('Enter');
    await family(page,'sam').waitFor();
    assert.equal(await settings(page).getAttribute('aria-current'),'page');
    await checkAccount(page,'merit.sam','MeritSam!');
    const samCode = await code(page);
    await button(page,'Unlink Demo Parent').waitFor();
    await shot(page,'settings-twilight');

    const parentTab = await beginPage(ctx);
    await chooseRole(parentTab,'parent');
    await settings(parentTab).click();
    await family(parentTab,'parent').waitFor();
    assert.equal(await settings(parentTab).getAttribute('aria-current'),'page');
    const parentCode = await code(parentTab);
    await checkAccount(parentTab,'merit.parent','MeritParent!');
    await button(parentTab,'Unlink Sam').waitFor();
    await shot(parentTab,'settings-parent');
    await nav(parentTab,'Dashboard');
    await parentTab.getByRole('heading',{name:'Custom goals'}).waitFor();

    for (const profilePage of [page,parentTab]) {
      for (const [width,height] of layoutViewports) {
        await profilePage.setViewportSize({width,height});
        await checkSettingsPosition(profilePage);
      }
      await profilePage.setViewportSize(viewport);
    }

    confirm(page,false);
    await button(page,'Unlink Demo Parent').click();
    assert.ok(await button(page,'Unlink Demo Parent').isVisible());
    confirm(page);
    await button(page,'Unlink Demo Parent').click();
    await requireText(page,'No parent linked yet.');
    await selectStudent(parentTab,'Sam').waitFor({state:'hidden'});
    await selectStudent(parentTab,'Mia').waitFor();
    await nav(parentTab,'Goals');
    await requireText(parentTab,'Mia’s goals');
    assert.equal(await selectStudent(parentTab,'Sam').count(),0);

    await page.reload();
    await requireText(page,'No parent linked yet.');
    const parentInput = page.getByLabel('Parent code',{exact:true});
    await parentInput.fill(samCode);
    await button(page,'Link to parent').click();
    assert.equal(await parentInput.evaluate(input => input.validationMessage),'Enter a valid parent code.');
    await parentInput.fill(' ' + parentCode.toLowerCase() + ' ');
    await parentInput.press('Enter');
    await button(page,'Unlink Demo Parent').waitFor();
    await selectStudent(parentTab,'Sam').waitFor();
    await selectStudent(parentTab,'Sam').click();
    await requireText(parentTab,'Sam’s goals');
    assert.deepEqual(await read(page),history);

    await settings(parentTab).click();
    const studentCode = parentTab.getByLabel('Student code',{exact:true});
    await studentCode.fill(parentCode);
    await button(parentTab,'Link to student').click();
    assert.equal(await studentCode.evaluate(input => input.validationMessage),'Enter a valid student code.');
    await studentCode.fill(samCode);
    await button(parentTab,'Link to student').click();
    await requireText(parentTab,'Sam is already linked to Demo Parent.');
    assert.equal(await button(parentTab,'Unlink Sam').count(),1);

    for (const name of ['Sam','Mia']) {
      confirm(parentTab);
      await button(parentTab,'Unlink ' + name).click();
      await button(parentTab,'Unlink ' + name).waitFor({state:'hidden'});
    }
    await requireText(page,'No parent linked yet.');
    await nav(parentTab,'Dashboard');
    const emptyDashboard = parentTab.getByRole('link',{name:'Link to student'});
    await emptyDashboard.waitFor();
    await nav(parentTab,'Goals');
    await parentTab.getByRole('heading',{name:'Goals',exact:true}).waitFor();
    await emptyDashboard.click();
    await requireText(parentTab,'No students linked yet.');
    await studentCode.fill(samCode);
    await button(parentTab,'Link to student').click();
    await button(parentTab,'Unlink Sam').waitFor();
    await button(page,'Unlink Demo Parent').waitFor();
    await parentTab.reload();
    await button(parentTab,'Unlink Sam').waitFor();
    assert.equal(await button(parentTab,'Unlink Mia').count(),0);

    await chooseRole(page,'mia');
    await family(page,'mia').waitFor();
    await checkAccount(page,'merit.mia','MeritMia!');
    await requireText(page,'No parent linked yet.');
    await shot(page,'settings-meadow');
    await parentTab.getByRole('button',{name:'About this demo'}).click();
    confirm(parentTab);
    await button(parentTab,'Reset demo').click();
    await requireText(parentTab,'Demo reset.');
    await button(page,'Unlink Demo Parent').waitFor();

    const mobilePage = await beginPage(phone);
    await checkSettingsPosition(mobilePage);
    await settings(mobilePage).tap();
    await family(mobilePage,'sam').waitFor();
    await shot(mobilePage,'390-settings-twilight');
    await chooseRole(mobilePage,'parent');
    await family(mobilePage,'parent').waitFor();
    await shot(mobilePage,'390-settings-parent');
    await mobilePage.setViewportSize({width:320,height:568});
    for (const id of ['parent','sam','mia']) {
      await chooseRole(mobilePage,id);
      await family(mobilePage,id).waitFor();
      await checkSettingsPosition(mobilePage);
      assert.ok(await noOverflow(mobilePage));
      assert.ok(await family(mobilePage,id).evaluate(node => node.scrollWidth <= node.clientWidth));
      const control = button(mobilePage,id === 'parent' ? 'Link to student' : 'Unlink Demo Parent');
      await control.scrollIntoViewIfNeeded();
      assert.ok(await control.evaluate(node => {
        const {left,right,top,bottom} = node.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
      }));
    }
    confirm(mobilePage);
    await button(mobilePage,'Unlink Demo Parent').tap();
    const unlinked = mobilePage.getByText('No parent linked yet.',{exact:true});
    await unlinked.scrollIntoViewIfNeeded();
    await shot(mobilePage,'320-settings-meadow-link');
    await mobilePage.getByLabel('Parent code',{exact:true}).fill(parentCode);
    await button(mobilePage,'Link to parent').tap();
    await button(mobilePage,'Unlink Demo Parent').waitFor();
    console.log('PASS demo account details, two-way family links, cross-tab and reload persistence, reset and phone layouts');
  } finally {
    await Promise.all([ctx.close(),phone.close()]);
  }
}

async function accountSettings() {
  const ctx = await context();
  const phone = await context(mobile);
  const name = page => page.getByLabel('Name',{exact:true});
  const username = page => page.getByLabel('Username',{exact:true});
  const password = page => page.getByLabel('Demo password',{exact:true});
  const edit = async page => {
    await button(page,'Edit account').click();
    assert.ok(await name(page).evaluate(input => document.activeElement === input));
  };
  const save = async page => {
    await button(page,'Save changes').click();
    await requireText(page,'Account details saved.');
    await button(page,'Edit account').waitFor();
  };

  try {
    const parent = await beginPage(ctx);
    const student = await beginPage(ctx);
    await chooseRole(parent,'parent');
    await settings(parent).click();
    await parent.locator('[data-account="parent"]').waitFor();
    await settings(student).click();
    await button(student,'Unlink Demo Parent').waitFor();
    await edit(parent);
    await parent.screenshot({path:destination+'account-edit-parent.png'});
    await name(parent).fill('Unsaved name');
    await button(parent,'Cancel').click();
    await requireText(parent,'Demo Parent');
    await edit(parent);
    await name(parent).fill('  Avery Parent  ');
    await username(parent).fill('avery.parent');
    const demoPassword = 'Demo "pass" & only';
    await password(parent).fill(demoPassword);
    await button(parent,'Show password').click();
    assert.equal(await password(parent).getAttribute('type'),'text');
    await save(parent);
    await button(student,'Unlink Avery Parent').waitFor();
    await parent.reload();
    await requireText(parent,'avery.parent');
    await requireText(parent,'Avery Parent');
    assert.equal(await password(parent).getAttribute('type'),'password');
    await button(parent,'Show password').click();
    assert.equal(await password(parent).inputValue(),demoPassword);

    await edit(student);
    await name(student).fill('   ');
    await button(student,'Save changes').click();
    assert.equal(await name(student).evaluate(input => input.validationMessage),'Enter a value for this field.');
    const displayName = 'Sam & <Friends> Study Club';
    await name(student).fill(displayName);
    await username(student).fill('AVERY.PARENT');
    await button(student,'Save changes').click();
    await requireText(student,'That username is already in use.');
    assert.equal(await name(student).inputValue(),displayName);
    await username(student).fill('sam.study');
    confirm(student,false);
    await nav(student,'Home');
    assert.equal(await username(student).inputValue(),'sam.study');
    await save(student);
    await button(parent,'Unlink ' + displayName).waitFor();
    await parent.setViewportSize({width:320,height:568});
    await nav(parent,'Dashboard');
    const renamedStudent = button(parent,displayName);
    await renamedStudent.waitFor();
    const picker = await renamedStudent.boundingBox();
    assert.ok(picker.x >= 0 && picker.x + picker.width <= 320);
    await nav(parent,'Goals');
    await requireText(parent,displayName + '’s goals');
    assert.ok(await noOverflow(parent));
    await student.setViewportSize({width:320,height:568});
    await nav(student,'Home');
    await student.getByRole('heading',{name:displayName,exact:true}).waitFor();
    assert.ok(await noOverflow(student));
    await chooseRole(student,'mia');
    await student.getByRole('heading',{name:'Mia',exact:true}).waitFor();
    await settings(student).click();
    await requireText(student,'merit.mia');
    await student.getByRole('button',{name:'About this demo'}).click();
    confirm(student);
    await button(student,'Reset demo').click();
    await requireText(student,'Demo reset.');
    await requireText(parent,'Sam’s goals');
    await settings(parent).click();
    await requireText(parent,'Demo Parent');
    await requireText(parent,'merit.parent');

    const mobilePage = await beginPage(phone);
    await settings(mobilePage).tap();
    for (const [id,display] of [['sam','Sam'],['mia','Mia'],['parent','Demo Parent']]) {
      await chooseRole(mobilePage,id);
      await mobilePage.locator(`[data-account="${id}"]`).waitFor();
      await mobilePage.setViewportSize({width:390,height:844});
      await edit(mobilePage);
      if (id === 'sam') await mobilePage.screenshot({path:destination+'390-account-edit-twilight.png'});
      await mobilePage.setViewportSize({width:320,height:568});
      const saveButton = button(mobilePage,'Save changes');
      await saveButton.scrollIntoViewIfNeeded();
      const bounds = await saveButton.boundingBox();
      assert.ok(bounds.width >= 44 && bounds.height >= 44 && bounds.y + bounds.height <= 568);
      assert.ok(await mobilePage.locator('#account-form').evaluate(form => {
        const fields = [...form.querySelectorAll('.account-field')];
        return fields.every((field,index) => {
          const input = field.querySelector('input');
          const following = fields[index + 1];
          const inputBounds = input.getBoundingClientRect();
          return inputBounds.height >= 44 && (!following ||
            inputBounds.top - field.querySelector('label').getBoundingClientRect().bottom < following.getBoundingClientRect().top - inputBounds.bottom);
        });
      }));
      assert.ok(await noOverflow(mobilePage));
      if (id === 'mia') await mobilePage.screenshot({path:destination+'320-account-edit-meadow.png'});
      await name(mobilePage).fill(display + ' Demo');
      await saveButton.tap();
      await requireText(mobilePage,display + ' Demo');
    }
    console.log('PASS editable account details, validation, cancel, name propagation, profile isolation, reset and touch save');
  } finally {
    await Promise.all([ctx.close(),phone.close()]);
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
    await nav(page,'Sessions');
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
    await nav(page,'Sessions');
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload();
    await page.getByRole('heading',{name:'Sessions',exact:true}).waitFor();
    await checkArtwork(page,'twilight-my-sessions','boy-seated');
    const missingArt = await page.evaluate(async () => {
      const names = ['twilight-study','twilight-my-sessions','flower-meadow-study','flower-meadow-my-sessions',
        'boy-seated','boy-seated-reading','girl-seated','girl-seated-reading'];
      const matches = await Promise.all(names.map(name => caches.match('/assets/' + name + '.webp')));
      return names.filter((_,index) => !matches[index]?.ok);
    });
    assert.deepEqual(missingArt,[],'All eight new artwork files should be cached for offline use.');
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
    const role = page.getByLabel('Demo role');
    await role.tap();
    await role.locator('option[value=mia]').tap();
    await page.getByRole('heading',{name:'Mia',exact:true}).waitFor();
    await role.tap();
    await role.locator('option[value=sam]').tap();
    await page.locator('.twilight .home').waitFor();
    await navigateStudy(page);
    await checkArtwork(page,'twilight-study','boy-seated-reading');
    await page.screenshot({path:destination+'390-student-study.png',fullPage:true});
    const subject = page.getByLabel('Study subject');
    await subject.tap();
    const reading = subject.locator('option').filter({hasText:'Reading'});
    assert.ok((await reading.boundingBox()).height >= 44);
    await reading.tap();
    assert.equal(await subject.inputValue(),'Reading');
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
    await nav(page,'Sessions');
    await page.locator('.student-sessions').waitFor();
    await checkArtwork(page,'twilight-my-sessions','boy-seated');
    for (const [theme,id] of [['twilight','sam'],['flower-meadow','mia']]) {
      if (id === 'mia') {
        await chooseRole(page,id);
        await page.getByRole('heading',{name:'Mia',exact:true}).waitFor();
        await nav(page,'Sessions');
      }
      const week = page.getByRole('group',{name:'Study week'});
      await week.locator('[data-date="2026-12-17"][aria-pressed=true]').waitFor();
      await page.screenshot({path:destination+'390-'+theme+'-my-sessions.png'});
      await page.getByRole('button',{name:'Show calendar, December 2026'}).tap();
      const calendar = page.getByRole('region',{name:'Study calendar'});
      await calendar.locator('[data-date="2026-12-17"][aria-pressed=true]').waitFor();
      await page.screenshot({path:destination+'390-'+theme+'-sessions-calendar.png'});
      await calendar.locator('[data-date="2026-12-18"]').tap();
      await requireText(page,'No sessions on this day');
      await week.locator('[data-date="2026-12-18"][aria-pressed=true]').waitFor();
    }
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
    const goalSubject = page.getByLabel('Goal',{exact:true});
    await goalSubject.tap();
    await goalSubject.locator('option[value=Science]').tap();
    await requireText(page,'90 minutes of science each week');
    await page.evaluate(() => { document.documentElement.style.fontSize = '20px'; });
    assert.ok(await noOverflow(page));
    console.log('PASS emulated 390 px layout, touch dropdown selection, enlarged base text and mobile Timelapse visibility pause');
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
        const start = new Date('2026-12-16T16:00:00-05:00').getTime();
        const end = start + 25 * 60000;
        sessions.add({id:'layout-mia-goal-session',studentId:'mia',subject:'Reading',start,end,
          intervals:[[start,end]],mode:'timer',state:'finished',points:25});
        const goals = tx.objectStore('goals');
        for (let i = 0; i < 4; i++) goals.add({id:'layout-goal-' + i,studentId:'sam',period:'weekly',subject:'Science',target:100+i});
        tx.oncomplete = resolve;
      });
      db.close();
    });
    await page.reload();
    await page.locator('.home').waitFor();

    async function checkParentDates(view) {
      const calendar = page.getByRole('region',{name:'Study calendar'});
      const dates = await calendar.locator('.date').evaluateAll(items => items.map(date => {
        const cell = date.getBoundingClientRect();
        const label = date.firstElementChild.getBoundingClientRect();
        const badge = date.querySelector('.goal-met')?.getBoundingClientRect();
        const right = badge?.right ?? label.right;
        return {
          day:date.dataset.date,
          centered:Math.abs(label.top + label.bottom - cell.top - cell.bottom) < 2 &&
            Math.abs(label.left + right - cell.left - cell.right) < 2,
          fits:label.left >= cell.left + 1 && right <= cell.right - 1,
          targetSize:cell.width >= 24 && cell.height >= 24,
          badgeClear:!badge || (badge.width > 0 && badge.height > 0 && badge.left >= label.right + 1.5 &&
            Math.abs(badge.top + badge.bottom - label.top - label.bottom) < 2)
        };
      }));
      const misplaced = dates.filter(date => !date.centered || !date.fits || !date.badgeClear || !date.targetSize);
      assert.deepEqual(misplaced,[],view + ' date spacing at ' + JSON.stringify(page.viewportSize()));
      assert.ok(await calendar.locator('.date .goal-met').count() > 0);
      assert.equal(await calendar.locator('.date.future .goal-met').count(),0);
    }

    async function checkStudyDots(view) {
      const calendar = page.getByRole('region',{name:'Study calendar'});
      const markers = await calendar.locator('.date .study-dot').evaluateAll(items => items.map(item => {
        const marker = item.getBoundingClientRect();
        const number = item.previousElementSibling;
        const label = number.getBoundingClientRect();
        const date = item.closest('.date');
        const cell = date.getBoundingClientRect();
        const selection = getComputedStyle(number,'::before');
        const selectionOverhang = selection.content === 'none' ? 0 : (parseFloat(selection.width) - label.height) / 2;
        return {
          day:date.dataset.date,
          visible:marker.width > 0 && marker.height > 0,
          gap:marker.top - label.bottom - selectionOverhang,
          offset:Math.abs((marker.left + marker.right - label.left - label.right) / 2),
          inside:marker.bottom <= cell.bottom && label.top - selectionOverhang >= cell.top - 0.1,
          cellHeight:cell.height,
          markerBottomGap:cell.bottom - marker.bottom
        };
      }));
      assert.ok(markers.length > 0 && markers.every(({visible,gap,offset,inside}) => visible && gap >= 1.5 && offset < 1 && inside),
        view + ' calendar markers at ' + JSON.stringify(page.viewportSize()) + ': ' + JSON.stringify(markers));
      assert.equal(await calendar.locator('.date.future .study-dot').count(),0);
    }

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
      const select = page.locator(id);
      const geometry = await select.evaluate(select => {
        const menu = select.getBoundingClientRect();
        const arrow = select.parentElement.querySelector('.select-chevron svg').getBoundingClientRect();
        const css = getComputedStyle(select);
        return {appearance:css.appearance, right:menu.right-arrow.right,
          center:Math.abs((menu.top+menu.bottom-arrow.top-arrow.bottom)/2),
          arrowWidth:arrow.width, padding:parseFloat(css.paddingRight)};
      });
      assert.equal(geometry.appearance,'base-select');
      assert.ok(geometry.right >= 4 && geometry.center < 1 &&
        geometry.padding >= geometry.right + geometry.arrowWidth + 3,JSON.stringify(geometry));

      const value = await select.inputValue();
      await select.click();
      await page.locator(id + ':open').waitFor();
      const picker = await select.evaluate(select => {
        const {clientWidth,clientHeight} = document.documentElement;
        const rows = [...select.options].map(option => option.getBoundingClientRect());
        const fits = rows.every(({left,right,top,bottom}) => left >= 0 && right <= clientWidth && top >= 0 && bottom <= clientHeight);
        return {fits, rows:rows.map(({x,y,width,height}) => [x,y,width,height]),
          styled:getComputedStyle(select,'::picker(select)').borderRadius === '12px'};
      });
      assert.ok(picker.fits && picker.styled, id + ' at ' + JSON.stringify(page.viewportSize()) + ': ' + JSON.stringify(picker));
      await page.keyboard.press('Escape');
      await page.locator(id + ':open').waitFor({state:'hidden'});
      assert.equal(await select.inputValue(), value);
      assert.ok(await select.evaluate(node => document.activeElement === node));
    }

    for (const [width,height] of layoutViewports) {
      await page.setViewportSize({width,height});
      await nav(page,'Home');
      await page.locator('.home').waitFor();
      await checkLayout('Home');
      const petRatio = await page.locator('.home-characters').evaluate(async scene => {
        const [child,pet] = scene.querySelectorAll('img');
        await Promise.all([child.decode(),pet.decode()]);
        return pet.getBoundingClientRect().height / child.getBoundingClientRect().height;
      });
      assert.ok(petRatio >= .18 && petRatio <= .29, 'Home pet proportion at ' + width + ' × ' + height);
      const homeSpacing = await page.locator('.home').evaluate(home => {
        const box = selector => home.querySelector(selector).getBoundingClientRect();
        const frame = home.getBoundingClientRect();
        const intro = box('.home-intro');
        const goals = box('.home-goals');
        return {
          gutterDifference:Math.abs(intro.left - frame.left - (frame.right - goals.right)),
          centerDifference:Math.abs((intro.top + intro.bottom - goals.top - goals.bottom) / 2),
          pointsFits:[...home.querySelector('.home-intro .points').children].every(item =>
            item.getBoundingClientRect().right <= intro.right + 1),
          mobileGap:Math.min(box('.home-characters').left - intro.right, goals.top - intro.bottom)
        };
      });
      assert.ok(homeSpacing.pointsFits, 'Home balance fits at ' + width + ' × ' + height);
      assert.ok(width > 690 ? homeSpacing.gutterDifference < 2 && homeSpacing.centerDifference < 2 : homeSpacing.mobileGap >= 7,
        'Home alignment at ' + width + ' × ' + height + ': ' + JSON.stringify(homeSpacing));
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
      await page.keyboard.press('Space');
      await page.locator('#study-subject:open').waitFor();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      assert.equal(await page.getByLabel('Study subject').inputValue(),'Reading');
      await pickTimelapse(page);
      const top = await page.locator('#study-subject').boundingBox();
      const mode = await page.locator('.mode-toggle').boundingBox();
      assert.ok(Math.abs(top.y-mode.y)<1 && Math.abs(top.height-mode.height)<1);
      await checkLayout('Study preview');

      await nav(page,'Sessions');
      await page.locator('.student-sessions').waitFor();
      const week = page.getByRole('group',{name:'Study week'});
      const dates = week.locator('[data-date]');
      const calendar = page.getByRole('region',{name:'Study calendar'});
      const showCalendar = page.getByRole('button',{name:'Show calendar, December 2026'});
      const hideCalendar = page.getByRole('button',{name:'Hide calendar, December 2026'});
      await checkLayout('Sessions weekly view');
      const controls = await week.evaluate(strip => {
        const month = strip.previousElementSibling.querySelector('.month-toggle').getBoundingClientRect();
        return {strip:strip.getBoundingClientRect().height, month:[month.width,month.height],
          buttons:[...strip.querySelectorAll('button')].map(button => {
            const {width,height} = button.getBoundingClientRect();
            return {width,height,fits:button.scrollWidth <= button.clientWidth};
          })};
      });
      const targetHeight = width <= 690 ? 44 : 38;
      assert.ok(controls.strip <= 51 && controls.month[0] <= 255 && controls.month[1] >= targetHeight &&
        controls.month[1] <= 44 && controls.buttons.every(button => button.width >= 24 && button.height >= targetHeight && button.fits),
      'Sessions date controls at ' + width + ' × ' + height + ': ' + JSON.stringify(controls));
      assert.equal(await dates.count(),7);
      assert.equal(await dates.first().getAttribute('data-date'),'2026-12-14');
      assert.equal(await dates.last().getAttribute('data-date'),'2026-12-20');
      assert.equal(await week.locator('[aria-pressed=true]').getAttribute('data-date'),'2026-12-17');
      await calendar.waitFor({state:'hidden'});
      await button(page,'Previous week').click();
      await week.locator('[data-date="2026-12-10"][aria-pressed=true]').waitFor();
      await requireText(page,'Thursday, Dec 10');
      await button(page,'Next week').click();
      await page.locator('.rows[data-session-day="2026-12-17"]').waitFor();
      await showCalendar.focus();
      await page.keyboard.press('Enter');
      await hideCalendar.waitFor();
      assert.ok(await hideCalendar.evaluate(node => document.activeElement === node));
      await checkLayout('Sessions calendar view');
      await checkStudyDots('Sam’s Sessions');
      const markedDate = calendar.locator('.date[aria-pressed=false]:has(.study-dot)').first();
      const day = await markedDate.getAttribute('data-date');
      const dayBox = await markedDate.boundingBox();
      await markedDate.focus();
      await page.keyboard.press('Enter');
      await calendar.waitFor({state:'hidden'});
      const selectedDate = week.locator(`[data-date="${day}"][aria-pressed=true]`);
      await selectedDate.waitFor();
      assert.ok(await selectedDate.evaluate(node => document.activeElement === node));
      await page.locator(`.rows[data-session-day="${day}"]`).waitFor();
      await showCalendar.click();
      await calendar.locator(`[data-date="${day}"][aria-pressed=true]`).waitFor();
      assert.deepEqual(await calendar.locator(`[data-date="${day}"]`).boundingBox(),dayBox);
      await checkStudyDots('Sam’s Sessions after selection');
      const sessionArt = await page.locator('.sessions-body').evaluate(async body => {
        const figures = body.querySelector('.session-characters');
        await Promise.all([...figures.querySelectorAll('img')].map(image => image.decode()));
        const art = figures.getBoundingClientRect();
        const calendar = body.querySelector('.calendar').getBoundingClientRect();
        return {height:art.height,
          overlaps:!(calendar.right <= art.left || calendar.bottom <= art.top)};
      });
      assert.ok(sessionArt.height >= 64 && !sessionArt.overlaps,
        'Sessions calendar and artwork at ' + width + ' × ' + height + ': ' + JSON.stringify(sessionArt));
      await button(page,'Previous month').click();
      await calendar.getByRole('heading',{name:'November 2026'}).waitFor();
      await checkLayout('Sessions with a six-week month');
      await calendar.locator('[data-date="2026-11-30"]').click();
      await week.locator('[data-date="2026-11-30"][aria-pressed=true]').waitFor();
      assert.equal(await dates.last().getAttribute('data-date'),'2026-12-06');
      await page.locator('.rows[data-session-day="2026-11-30"]').waitFor();
      await page.getByRole('button',{name:'Show calendar, November 2026'}).click();
      await button(page,'Next month').click();
      await calendar.getByRole('heading',{name:'December 2026'}).waitFor();
      await calendar.locator('[data-date="2026-12-17"]').click();
      await page.locator('.rows[data-session-day="2026-12-17"]').waitFor();
      const rows = page.locator('.rows');
      assert.ok(await rows.evaluate(node => node.scrollHeight > node.clientHeight));
      await rows.focus();
      await page.keyboard.press('PageDown');
      await page.waitForFunction(() => document.querySelector('.rows').scrollTop > 0);
      assert.equal(await page.evaluate(() => window.scrollY),0);

      await chooseRole(page,'mia');
      await page.getByRole('heading',{name:'Mia',exact:true}).waitFor();
      await nav(page,'Sessions');
      await page.locator('.student-sessions').waitFor();
      await showCalendar.click();
      await checkStudyDots('Mia’s Sessions');
      await hideCalendar.click();
      await calendar.waitFor({state:'hidden'});

      await chooseRole(page,'parent');
      await page.locator('.dashboard').waitFor();
      await checkLayout('Parent Dashboard');
      await checkParentDates('Parent Dashboard for Sam');
      await button(page,'Mia').click();
      await page.locator('[data-child="mia"][aria-pressed=true]').waitFor();
      const miaGoalDate = page.locator('.dashboard [data-date="2026-12-16"]');
      await miaGoalDate.click();
      await page.locator('.dashboard [data-date="2026-12-16"][aria-pressed=true] .goal-met').waitFor();
      await checkParentDates('Parent Dashboard for Mia');
      if (width === 320 && height === 568) {
        await miaGoalDate.focus();
        await page.keyboard.press('Tab');
        const nextDate = page.locator('.dashboard [data-date="2026-12-17"]');
        assert.ok(await nextDate.evaluate(el => el.matches(':focus-visible')));
        await page.keyboard.press('Shift+Tab');
        assert.ok(await miaGoalDate.evaluate(el => el.matches(':focus-visible')));
        await page.screenshot({path:destination+'320-parent-dashboard-calendar.png'});
      }
      await button(page,'Sam').click();
      await page.locator('[data-child="sam"][aria-pressed=true]').waitFor();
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
      const landscape = width > 690 && height <= 530;
      const editorGaps = await page.locator('.goal-editor').evaluate((editor,landscape) => {
        const box = selector => editor.querySelector(selector).getBoundingClientRect();
        const subject = box('.goal-subject');
        const period = box('.period-field');
        const target = box('.target-field');
        const summary = box('.target-summary');
        const save = box('.primary');
        return {
          heading:box('[for="goal-subject"]').top - box('h2').bottom,
          fields:landscape ? [] : [period.top - subject.bottom, box('[for="goal-target"]').top - period.bottom],
          summary:[summary.top - target.bottom, save.top - summary.bottom],
          footer:box('.editor-footer').top - save.bottom
        };
      },landscape);
      const shortPhone = width <= 690 && height <= 600;
      const minimumGap = landscape ? 7 : shortPhone ? 8 : 14;
      assert.ok([editorGaps.heading,...editorGaps.fields,...editorGaps.summary].every(gap => gap >= minimumGap) &&
        editorGaps.footer >= (landscape || shortPhone ? 5 : 9), 'Goal editor spacing at ' + width + ' × ' + height + ': ' + JSON.stringify(editorGaps));
      await button(page,'Cancel').click();
      await chooseRole(page,'sam');
      await page.locator('.home').waitFor();
    }
    console.log('PASS fixed views, Study timer, calendar and goal editor spacing, dropdowns, goal pagination and scrolling confined to day sessions');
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
      const child = id === 'sam' ? 'boy' : 'girl';
      await checkArtwork(page,name,child);
      await shot(name+'-home');
      await navigateStudy(page);
      await checkArtwork(page,name+'-study',child+'-seated-reading');
      await pickTimelapse(page);
      await page.waitForFunction(() => document.querySelector('#camera-view')?.readyState >= 2);
      await shot(name+'-study');
      if (id === 'mia') {
        await button(page,'Timer only').click();
        await addStudy(page,'Science',12);
      }
      await nav(page,'Sessions');
      await page.getByRole('heading',{name:'Sessions',exact:true}).waitFor();
      await checkArtwork(page,name+'-my-sessions',child+'-seated');
      if (id === 'mia') assert.match(await page.locator('.day-header p').textContent(),/42 min/);
      await shot(name+'-my-sessions');
      await page.getByRole('button',{name:'Show calendar, December 2026'}).click();
      await shot(name+'-sessions-calendar');
      if (id === 'sam') {
        await navigateStudy(page);
        await addStudy(page,'Math',10,'timelapse');
      }
    }
    await chooseRole(page,'parent');
    await requireText(page,'30 / 60 min');
    await shot('parent-dashboard');
    await nav(page,'Goals');
    await page.getByRole('heading',{name:'Sam’s goals'}).waitFor();
    await shot('parent-goals');
    console.log('PASS ten 1440 px reference screenshots captured, including both Sessions views');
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
  const checks = {captureScreenshots,sharedFlow,interruptions,goalAndCalendar,customGoals,familySettings,accountSettings,repeatSubjects,offlineAndExpiry,mobileChecks,fixedLayout,nativeCamera,nativeFallback:() => nativeCamera(true)};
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
