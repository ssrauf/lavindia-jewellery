// Run on an otherwise idle machine, on loopback, against a built and seeded Worker.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const dir = process.env.QA_TOOL_DIR;
const base = new URL(process.env.QA_BASE_URL || 'http://127.0.0.1:3101');
if (!dir || !['127.0.0.1','localhost','[::1]'].includes(base.hostname) || base.username || base.password || base.protocol !== 'http:') throw Error('Use a local Worker and set QA_TOOL_DIR to the Lighthouse installation.');
const output = path.resolve(process.env.QA_ARTIFACT_DIR || '/tmp/lavindia-lighthouse');
await fs.mkdir(output,{recursive:true});
const text = async route => { const r=await fetch(new URL(route,base), {redirect:'error'}); if(r.status!==200) throw Error(`Expected 200 for ${route}`); return r.text(); };
const listing=await text('/shop'); const product=listing.match(/href="(\/p\/[a-z0-9-]+)"/)?.[1];
if(!product || !(await text('/admin/')).includes('password')) throw Error('Expected seeded SSR and current merchant login.');
const categories=['performance','accessibility','best-practices','seo']; const results=[];
for (const [label,route] of [['home','/'],['shop','/shop'],['product',product]]) {
  const body=await text(route);const title=body.match(/<title>([^<]+)<\/title>/i)?.[1];
  if(!title || !body.includes('<h1') || !body.includes('application/ld+json')) throw Error('Missing real page content: '+route);
  const runs=[];
  for(let run=1;run<=3;run++) {
    const file=path.join(output,`${label}-${run}.json`);
    execFileSync(path.join(dir,'node_modules/.bin/lighthouse'),[new URL(route,base).href,'--quiet','--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage','--output=json',`--output-path=${file}`,`--only-categories=${categories.join(',')}`],{env:{...process.env,CHROME_PATH:process.env.CHROME_PATH||'/usr/bin/chromium'},stdio:['ignore','ignore','inherit']});
    const j=JSON.parse(await fs.readFile(file,'utf8'));if(j.runtimeError || j.audits['http-status-code']?.score!==1 || new URL(j.finalDisplayedUrl||j.finalUrl).pathname!==route) throw Error('Invalid audit for '+route);
    const scores=Object.fromEntries(categories.map(k=>[k,Math.round(j.categories[k].score*100)]));
    runs.push({run,scores,lcp_ms:j.audits['largest-contentful-paint'].numericValue,cls:j.audits['cumulative-layout-shift'].numericValue,tbt_ms:j.audits['total-blocking-time'].numericValue}); console.log(label,run,scores);
  }
  const median=values=>[...values].sort((a,b)=>a-b)[1]; const scores=Object.fromEntries(categories.map(k=>[k,median(runs.map(x=>x.scores[k]))]));
  results.push({route,title,runs,median:{scores,lcp_ms:median(runs.map(x=>x.lcp_ms)),cls:median(runs.map(x=>x.cls))}});
  await fs.writeFile(path.join(output,'median-summary.json'),JSON.stringify({scope:'Local mobile Lighthouse; three cold browser runs per route. No field INP.',results},null,2)+'\n');
}
if(results.some(r=>Object.values(r.median.scores).some(s=>s<95))) process.exitCode=1;
