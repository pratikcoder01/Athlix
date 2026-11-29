const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { chromium } = require('playwright');
const AxeBuilder = require('@axe-core/playwright').default;
const base = process.env.ATHLIX_E2E_BASE_URL || 'http://127.0.0.1:3100';
if (!['localhost','127.0.0.1'].includes(new URL(base).hostname)) throw Error('Isolated app only');
const output = process.env.ATHLIX_JUDGE_ARTIFACT_DIR || path.resolve(__dirname,'../../../.task-tools/buildfest-after');
(async()=>{
  await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch({headless:true,...(process.platform==='win32'?{channel:'msedge'}:{})});
  let checks=0; const failures=[], writes=[];
  try { for(const theme of ['dark','light']) {
    const context=await browser.newContext({reducedMotion:'reduce'});
    await context.route('**/api/**',route=>{const req=route.request(); if(!req.url().endsWith('/api/auth/session'))writes.push(req.method()+' '+new URL(req.url()).pathname); return route.fulfill({status:401,contentType:'application/json',body:'{"success":false}'});});
    await context.routeWebSocket('**/socket.io/**',socket=>socket.close());
    await context.addInitScript(theme=>localStorage.setItem('athlix-theme-storage',JSON.stringify({state:{theme},version:0})),theme);
    const page=await context.newPage(); page.on('pageerror',e=>failures.push(e.message));
    for(const route of ['/','/demo','/showcase']) {
      await page.goto(base+route,{waitUntil:'networkidle'});
      for(const width of [320,375,390,768,1024,1440,1920,3840]) {
        await page.setViewportSize({width,height:1000}); await page.evaluate(()=>document.fonts.ready);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${route} ${theme} ${width} overflow`); checks++;
        if([375,1440].includes(width)) await page.screenshot({path:path.join(output,`${route==='/'?'home':route.slice(1)}-${theme}-${width}.png`)});
      }
      const axe=await new AxeBuilder({page}).include('main').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
      assert.deepEqual(axe.violations.map(v=>v.id),[],`${route} accessibility`);
    }
    await page.goto(base+'/demo',{waitUntil:'networkidle'});
    await page.getByRole('button',{name:'Next frame',exact:true}).click(); await page.getByText('Frame 2 / 21',{exact:false}).waitFor();
    const download=page.waitForEvent('download'); await page.getByRole('button',{name:'Download sample report'}).click();
    const file=await (await download).path(); const report=JSON.parse(await fs.readFile(file,'utf8')); assert.equal(report.sampleOnly,true);assert.equal(report.frames.length,21);
    await page.getByRole('button',{name:'Tournament',exact:true}).click();
    for(let i=0;i<7;i++){const ready=page.locator('button').filter({hasText:/^\w+ \(sample\)$/}); const available=await ready.all();let selected=false;for(const b of available)if(await b.isEnabled()){await b.click();selected=true;break;}if(!selected)break;}
    await page.getByRole('status').filter({hasText:'Winner:'}).waitFor();
    await page.getByRole('button',{name:'Athlete workspace',exact:true}).click();await page.getByRole('button',{name:'Add sample session'}).click();await page.getByText('Weekly total: 65 minutes',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Academy attendance',exact:true}).click();await page.getByLabel('Ari (sample)',{exact:true}).check(); await page.getByText('1 of 4 fictional members present').waitFor();
    await page.getByRole('button',{name:'Reset all samples'}).click();await page.getByText('0 of 4 fictional members present').waitFor();
    await context.close();
  } assert.deepEqual(failures,[]);assert.deepEqual(writes,[]);
  await fs.writeFile(path.join(output,'results.json'),JSON.stringify({passed:true,viewportChecks:checks,themes:['dark','light'],screenshots:12,unexpectedApis:writes,pageErrors:failures},null,2));console.log('PASS judge demo interactions, download, isolation, Axe, themes and',checks,'viewport checks');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
