import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,existsSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {createServer} from 'node:net';
import {createRegressionContext} from './browser-context.mjs';
const require=createRequire(new URL('../tooling/gym/package.json',import.meta.url));
const {chromium,webkit}=require('playwright');
const root=resolve(new URL('..',import.meta.url).pathname),temp=mkdtempSync(join(tmpdir(),'zawana-auth-browser-'));
const port=async()=>{const server=createServer();await new Promise(done=>server.listen(0,'127.0.0.1',done));const value=server.address().port;await new Promise(done=>server.close(done));return value;};
const apiPort=await port(),uiPort=await port(),origin=`http://127.0.0.1:${uiPort}`,fixture=join(temp,'accounts.json');
const env={...process.env,NODE_ENV:'test',AUTH_MODE:'firebase',DATABASE_URL:`file:${join(temp,'auth.db')}`,CLIENT_URL:origin,PORT:String(apiPort),AUTH_BROWSER_FIXTURE:fixture,VITE_AUTH_MODE:'firebase',VITE_API_URL:`${origin}/api`,VITE_FIREBASE_API_KEY:'fixture-public-key',VITE_FIREBASE_PROJECT_ID:'zawana-auth-fixture',VITE_FIREBASE_AUTH_DOMAIN:'zawana-auth-fixture.firebaseapp.com',VITE_FIREBASE_APP_ID:'1:123456789:web:fixture'};
const children=[];let logs='',browser;
const start=(args,cwd)=>{const child=spawn(process.execPath,args,{cwd,env,stdio:['ignore','pipe','pipe']});for(const stream of [child.stdout,child.stderr])stream.on('data',data=>logs+=data);children.push(child);};
const ready=async check=>{for(let i=0;i<160;i++){if(children.some(child=>child.exitCode!==null))throw Error(logs);if(await check())return;await new Promise(done=>setTimeout(done,100));}throw Error(`Fixture readiness failed: ${logs}`);};
const homes={member:'/member',coach:'/coach',admin:'/admin',gym_fo:'/gym-fo',clinic_fo:'/clinic-fo',badminton_fo:'/badminton-fo',store_fo:'/store-fo',cafe_fo:'/cafe',doctor:'/doctor',owner:'/owner'};
try{
 writeFileSync(join(temp,'auth.db'),'');
 execFileSync(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{cwd:join(root,'backend'),env,stdio:'pipe'});
 start(['--import','tsx','tests/auth-browser-fixture.ts'],join(root,'backend'));
 // Match production's same-origin API while preserving its Origin header.
 start(['--input-type=module','-e',`import {createServer} from 'vite';const server=await createServer({server:{host:'127.0.0.1',port:${uiPort},strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:${apiPort}',changeOrigin:false}}}});await server.listen();`],root);
 await ready(async()=>existsSync(fixture)&&await fetch(origin).then(response=>response.ok).catch(()=>false));
 const accounts=JSON.parse(readFileSync(fixture,'utf8'));
 const engine=process.env.AUTH_BROWSER==='webkit'?webkit:chromium;
 const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
 browser=await engine.launch({headless:true,...(engine===chromium&&existsSync(chrome)?{executablePath:chrome}:{})});
 const contextFor=async(mobile,account)=>{
  const context=await createRegressionContext(browser,{viewport:mobile?{width:390,height:844}:{width:1440,height:1000},...(engine===chromium?{isMobile:mobile}:{}),hasTouch:mobile,reducedMotion:'reduce'});
  // Safari proactively loads popup helpers before password authentication.
  // This synthetic project has no hosted popup helper: exercise the SDK's
  // handled failure path immediately instead of waiting for external DNS/HTTPS.
  await context.route('https://apis.google.com/**',route=>route.abort('failed'));
  await context.route('https://zawana-auth-fixture.firebaseapp.com/**',route=>route.abort('failed'));
  await context.route('https://identitytoolkit.googleapis.com/**',async route=>{
   const request=route.request(),path=new URL(request.url()).pathname;
   if(path.includes('signInWithPassword')){
    const input=request.postDataJSON();
    if(input.password!=='Fixture-password-1!')return route.fulfill({status:400,json:{error:{message:'INVALID_LOGIN_CREDENTIALS'}}});
    return route.fulfill({json:{localId:account.uid,email:account.email,displayName:account.role,idToken:account.token,refreshToken:`fixture-refresh-${account.role}`,expiresIn:'3600',registered:true}});
   }
   if(path.includes('lookup'))return route.fulfill({json:{users:[{localId:account.uid,email:account.email,emailVerified:true,displayName:account.role,providerUserInfo:[{providerId:'password',email:account.email,rawId:account.email}]}]}});
   if(path.includes('recaptchaConfig'))return route.fulfill({json:{recaptchaEnforcementState:[]}});
   throw Error(`Unexpected fixture Firebase endpoint: ${path}`);
  });
  await context.route('https://securetoken.googleapis.com/**',route=>route.fulfill({json:{id_token:account.token,access_token:account.token,refresh_token:`fixture-refresh-${account.role}`,expires_in:'3600',user_id:account.uid,project_id:'zawana-auth-fixture'}}));
  return context;
 };
 for(const mobile of [false,true]){
  for(const account of accounts){
   const context=await contextFor(mobile,account),page=await context.newPage();
   const pending=new Map();page.on('request',request=>{const url=new URL(request.url());if(/identitytoolkit|securetoken|apis\.google\.com|zawana-auth-fixture/.test(url.hostname)||/^\/api\/(?:auth|health)(?:\/|$)/.test(url.pathname))pending.set(request,{host:url.hostname,path:url.pathname})});page.on('requestfinished',request=>pending.delete(request));page.on('requestfailed',request=>pending.delete(request));
   await page.goto(`${origin}/login`);
   await page.getByLabel('Email address',{exact:true}).fill(account.email);
   if(account.role==='badminton_fo'){
    await page.getByLabel('Password',{exact:true}).fill('Wrong-fixture-password');
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.getByRole('alert').filter({hasText:'email or password was not accepted'}).waitFor();
   }
   await page.getByLabel('Password',{exact:true}).fill('Fixture-password-1!');
   await page.getByRole('button',{name:'Sign in',exact:true}).click();
   try { await page.waitForURL(url=>url.pathname===homes[account.role],{timeout:35000}); } catch(error) { console.error(JSON.stringify({role:account.role,mobile,url:page.url(),alerts:await page.getByRole('alert').allTextContents(),pending:[...pending.values()],busy:await page.locator('[aria-busy=true]').count()})); throw error; }
   const me=await page.evaluate(async api=>{const response=await fetch(api+'/auth/me',{headers:{Authorization:`Bearer ${localStorage.getItem('zawana_access_token')}`},cache:'no-store'});return {status:response.status,cache:response.headers.get('Cache-Control'),body:await response.json()};},`${origin}/api`);
   assert.equal(me.status,200);assert.equal(me.body.role,account.role);assert.equal(me.cache,'no-store');
   const cookie=(await context.cookies()).find(cookie=>cookie.name==='zawana_refresh');assert.ok(cookie?.httpOnly);assert.equal(cookie.path,'/api/auth');assert.doesNotMatch(await page.evaluate(()=>document.cookie),/zawana_refresh/);
   await context.close();
  }
  for(const failure of [
   {status:403,code:'FORBIDDEN_ORIGIN',message:'website address'},
   {status:503,code:'AUTH_DATABASE_UNAVAILABLE',message:'could not reach your account'},
   {status:500,code:'AUTH_DATABASE_ERROR',message:'could not load your account'},
   {status:500,code:'AUTH_INTERNAL_ERROR',message:'could not be completed'},
   {status:401,code:'SESSION_REVOKED',message:'session has expired'},
   {network:true,message:'connection was interrupted'},
  ]){
   const context=await contextFor(mobile,accounts.find(account=>account.role==='badminton_fo'));
   await context.route('**/api/auth/session',route=>failure.network?route.abort('failed'):route.fulfill({status:failure.status,json:{code:failure.code,message:'PRIVATE SQL token credential',requestId:'auth-browser-reference',retryable:failure.status===503}}));
   const page=await context.newPage();await page.goto(`${origin}/login`);
   await page.getByLabel('Email address',{exact:true}).fill('badminton_fo@example.test');await page.getByLabel('Password',{exact:true}).fill('Fixture-password-1!');
   await page.getByRole('button',{name:'Sign in',exact:true}).click();
   const expected=failure.network?/connection was interrupted|verification timed out or was interrupted|could not connect/i:failure.message;
   const alert=page.getByRole('alert').filter({hasText:expected});
   try{await alert.waitFor({timeout:35000})}catch(error){console.error(JSON.stringify({engine:process.env.AUTH_BROWSER||'chromium',case:failure.code||'network',mobile,alerts:await page.getByRole('alert').allTextContents()}));throw error}
   if(failure.network)console.log(JSON.stringify({check:'interrupted_auth_request',engine:process.env.AUTH_BROWSER||'chromium',mobile,outcome:/timed out/.test(await alert.innerText())?'bounded_verification_timeout':'network_interruption'}));
   if(!failure.network)assert.match(await alert.innerText(),/Reference: auth-browser-reference/);assert.doesNotMatch(await alert.innerText(),/PRIVATE|SQL|credential/);
   assert.equal(new URL(page.url()).pathname,'/login');
   assert.equal(await page.evaluate(()=>localStorage.getItem('zawana_access_token')),null);
   if(failure.code==='AUTH_DATABASE_UNAVAILABLE'){
    await context.unroute('**/api/auth/session');
    await page.getByRole('button',{name:'Retry verification',exact:true}).click();
    await page.waitForURL(url=>url.pathname==='/badminton-fo');
   }
   await context.close();
  }
 }
 console.log(JSON.stringify({ok:true,engine:process.env.AUTH_BROWSER||'chromium',roles:accounts.map(account=>account.role),layouts:['desktop','mobile'],checks:['Firebase SDK sign-in with isolated REST/verification fixtures','real HTTP session exchange and protected /auth/me per role','HttpOnly refresh cookie boundary','safe traceable origin/database/internal/expired messages','invalid credentials, interrupted network and explicit recovery after a database outage'],limitations:['Synthetic Firebase proofs; real Admin verification covered separately','Viewport/touch emulation, not physical devices']}));
}catch(error){console.error(error);console.error(logs.slice(-4000));process.exitCode=1;}
finally{await browser?.close();for(const child of children)child.kill('SIGTERM');rmSync(temp,{recursive:true,force:true});}
