import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const dest = path.join(here, 'E');
await fs.mkdir(dest, {recursive:true});
const browser = await chromium.launch({channel:'chrome', headless:true,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-timer-throttling']});
try {
  const page = await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const response = page.waitForResponse(r => r.url().endsWith('/merit-boy.glb'));
  await page.goto('http://127.0.0.1:4187/');
  assert.equal((await response).status(),200);
  const canvas = page.locator('canvas');
  const state = async name => page.waitForFunction(n => document.querySelector('canvas').dataset.action===n,name,{timeout:12000});
  await state('Idle');
  const alpha = await canvas.evaluate(c => c.getContext('webgl2').getContextAttributes().alpha);
  assert.equal(alpha,true);
  await page.evaluate(() => {
    window.actionLog=[];
    const c=document.querySelector('canvas');
    new MutationObserver(() => window.actionLog.push({state:c.dataset.action,time:performance.now()}))
      .observe(c,{attributes:true,attributeFilter:['data-action']});
  });
  await page.screenshot({path:path.join(dest,'desktop.png'),omitBackground:true});
  await page.mouse.move(550,450);await page.mouse.down();await page.mouse.move(720,455,{steps:5});await page.mouse.up();
  assert.equal(await canvas.getAttribute('data-action'),'Idle');
  const yaw=Number(await canvas.getAttribute('data-rotation'));assert(Math.abs(yaw)>1);
  await page.mouse.move(720,455);await page.mouse.down();await page.mouse.move(550,450,{steps:3});await page.mouse.up();
  await page.mouse.move(330,420);await page.mouse.down();await page.mouse.move(1010,420,{steps:8});await page.mouse.up();
  const fullTurn=Number(await canvas.getAttribute('data-rotation'));
  assert(Math.abs(fullTurn-2*Math.PI)<.01);assert.equal(await canvas.getAttribute('data-action'),'Idle');
  await canvas.click({position:{x:720,y:410}});
  await state('ClickPeace');
  await page.mouse.click(720,410);
  assert.equal(await canvas.getAttribute('data-action'),'ClickPeace');
  const beforeGestureDrag=Number(await canvas.getAttribute('data-rotation'));
  await page.mouse.move(650,435);await page.mouse.down();await page.mouse.move(711,439,{steps:3});await page.mouse.up();
  assert(Math.abs(Number(await canvas.getAttribute('data-rotation'))-beforeGestureDrag)>.4);
  assert.equal(await canvas.getAttribute('data-action'),'ClickPeace');
  await page.waitForTimeout(380);
  await page.screenshot({path:path.join(dest,'peace.png'),omitBackground:true});
  await state('Idle');await page.waitForTimeout(300);
  let log = await page.evaluate(()=>window.actionLog);
  assert.equal(log.filter(e=>e.state==='ClickPeace').length,1);
  await canvas.focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
  await state('ClickPeace');await state('Idle');
  const layouts=[];
  for (const [width,height] of [[390,844],[320,568],[844,390]]) {
    await page.setViewportSize({width,height});await page.waitForTimeout(180);
    layouts.push(await page.evaluate(()=>{
      const box=document.querySelector('canvas').getBoundingClientRect();
      const hint=document.querySelector('#hint span').getBoundingClientRect();
      return {width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
        canvasHeight:box.height,hintTop:hint.top,hintBottom:hint.bottom};
    }));
    await page.screenshot({path:path.join(dest,width+'.png'),omitBackground:true});
  }
  for(const result of layouts){
    assert(result.scrollWidth<=result.width);assert(result.canvasHeight<=result.hintTop);
    assert(result.hintBottom<=result.height);
  }
  await page.waitForFunction(()=>document.querySelector('canvas').dataset.action==='IdleScratch',null,{timeout:47500});
  await page.waitForTimeout(780);await page.screenshot({path:path.join(dest,'scratch.png'),omitBackground:true});
  await state('Idle');
  log=await page.evaluate(()=>window.actionLog);
  const scratch=log.findIndex(e=>e.state==='IdleScratch');
  const delay=(log[scratch].time-log[scratch-1].time)/1000;
  assert(delay>=19.8 && delay<46);
  const touch=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const phone=await touch.newPage();
  await phone.goto('http://127.0.0.1:4187/');
  await phone.waitForSelector('canvas[data-action="Idle"]');
  await phone.touchscreen.tap(195,390);
  await phone.waitForSelector('canvas[data-action="ClickPeace"]');
  await phone.waitForSelector('canvas[data-action="Idle"]');
  await touch.close();
  assert.deepEqual(errors.filter(x=>!x.includes('favicon')),[]);
  const results={glbStatus:200,webglAlpha:alpha,dragRadians:yaw,fullTurnRadians:fullTurn,layouts,observedScratchDelaySeconds:delay,actions:log,touchTap:true,errors};
  await fs.writeFile(path.join(here,'browser-results.json'),JSON.stringify(results,null,2));
  console.log(JSON.stringify(results));
} finally { await browser.close(); }
