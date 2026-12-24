import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const dir=path.dirname(fileURLToPath(import.meta.url));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage();
  const result=[];
  for (const [name,duration,times] of [
    ['Idle',3,[.02,.75,1.5,2.25,2.95]],
    ['IdleScratch',2.5,[.02,.30,.75,.96,1.15,1.38,1.58,2.1,2.46]],
    ['ClickPeace',2,[.02,.20,.52,1.04,1.45,1.75,1.95]]]) {
    const data=await fs.readFile(path.join(dir,'..','motion',name+'.mp4'));
    const sample=await page.evaluate(async ({b64,times})=>{
      const video=document.createElement('video');
      const loaded=new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject;});
      video.src='data:video/mp4;base64,'+b64;video.muted=true;await loaded;
      const w=160,h=192,canvas=document.createElement('canvas');
      canvas.width=w*times.length;canvas.height=h;
      const ctx=canvas.getContext('2d');
      for(let i=0;i<times.length;i++){
        const sought=new Promise(resolve=>video.onseeked=resolve);
        video.currentTime=times[i];await sought;ctx.drawImage(video,i*w,0,w,h);
      }
      return {duration:video.duration,width:video.videoWidth,height:video.videoHeight,plate:canvas.toDataURL('image/jpeg',.91).split(',')[1]};
    },{b64:data.toString('base64'),times});
    assert(Math.abs(sample.duration-duration)<.01);
    assert.equal(sample.width,360);assert.equal(sample.height,432);
    await fs.writeFile(path.join(dir,'D',name+'-encoded.jpg'),Buffer.from(sample.plate,'base64'));
    result.push({name,duration:sample.duration,width:sample.width,height:sample.height,decodedAt:times});
  }
  await fs.writeFile(path.join(dir,'movie-results.json'),JSON.stringify(result,null,2));console.log(result);
} finally {await browser.close();}
