import { spawn } from 'node:child_process';
import { readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const project = fileURLToPath(new URL('../',import.meta.url));
const location = file => path.join(project,'verification',file);
const criteria = JSON.parse(await readFile(location('criteria.json'),'utf8'));
const release = process.argv.includes('--release');

function run([program,...args]) {
  return new Promise(resolve => {
    const env = {...process.env};
    delete env.MERIT_BROWSER_CASE;
    const child = spawn(program,args,{cwd:project,stdio:'inherit',env});
    child.once('error',error => resolve({status:'failed', error:error.message}));
    child.once('exit',(code,signal) => resolve({status:code === 0 ? 'passed' : 'failed',code,signal}));
  });
}

const results = [];
console.log(criteria.objective);
for (const check of criteria.checks) {
  console.log('\n' + check.id + ' | ' + check.evidence);
  const start = Date.now();
  results.push({id:check.id,...await run(check.command), elapsedMs:Date.now()-start});
}

let manual = {};
try { manual = JSON.parse(await readFile(location('review.json'),'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
for (const review of criteria.review) {
  const entry = manual[review.id];
  const status = entry?.evidence && ['passed','failed','partial','unverified'].includes(entry.status) ? entry.status : 'pending';
  let valid = status !== 'pending';
  for (const artifact of entry?.artifacts ?? []) {
    try { await access(location(artifact)); } catch { valid = false; }
  }
  results.push({id:review.id, status:valid ? status : 'pending', evidence:entry?.evidence});
  console.log(review.id + ' | ' + (valid ? status : 'pending'));
}

await writeFile(location('latest.json'),JSON.stringify({objective:criteria.objective, checkedAt:new Date().toISOString(), results},null,2) + '\n');
const invalid = results.filter(result => result.status === 'failed' || release &&
  (result.status === 'pending' || result.status !== 'passed' && !criteria.review.find(review => review.id === result.id)?.allowsLimitations));
if (invalid.length) {
  console.error('Verification gate failed: ' + invalid.map(result => result.id).join(', '));
  process.exitCode = 1;
} else {
  console.log('Verification report written to verification/latest.json');
}
