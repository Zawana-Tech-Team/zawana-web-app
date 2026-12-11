import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createRegressionContext} from './browser-context.mjs';

const require=createRequire(new URL('../tooling/gym/package.json',import.meta.url));
const {chromium}=require('playwright');
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser=await chromium.launch({headless:true,...(existsSync(chrome)?{executablePath:chrome}:{})});
try{
 const context=await createRegressionContext(browser);
 const page=await context.newPage();page.setDefaultTimeout(3000);
 for(let visit=0;visit<3;visit++){
  await page.setContent(`<!doctype html><html><body>
   <button id="continue">Open check-in</button><output id="result"></output>
   <dialog aria-label="Notice: Website Under Testing"><form method="dialog"><button>I understand</button></form></dialog>
   <script>(()=>{
    window.acknowledgments=0;window.operations=0;
    const notice=document.querySelector('dialog');
    notice.addEventListener('close',()=>{if(++window.acknowledgments===1)notice.showModal()});
    document.querySelector('#continue').onclick=()=>{window.operations++;document.querySelector('#result').textContent='Check-in ready'};
    notice.showModal();
   })()</script></body></html>`);
  await page.getByRole('button',{name:'Open check-in',exact:true}).click();
  assert.equal(await page.locator('#result').textContent(),'Check-in ready');
  assert.deepEqual(await page.evaluate(()=>({acknowledgments:window.acknowledgments,operations:window.operations,open:document.querySelector('dialog').open})),{acknowledgments:2,operations:1,open:false});
 }
 console.log('PASS Notice reopened during dismissal is acknowledged again; check-in action executes once after dismissal across document loads.');
}finally{await browser.close()}
