import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3002';
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
const context=await browser.newContext({viewport:{width:320,height:820}}),page=await context.newPage();
const errors=[],checks=[];page.on('pageerror',error=>errors.push(error.message));
await page.addInitScript(()=>{window.__cspViolations=[];document.addEventListener('securitypolicyviolation',event=>window.__cspViolations.push(event.effectiveDirective));});
try{
 let previousNonce;
 for(const path of ['/','/auth','/join','/loyalty']){
  const response=await page.goto(base+path,{waitUntil:'networkidle'}),headers=response.headers();
  const policy=headers['content-security-policy'];assert.ok(policy);assert.ok(!policy.includes('unsafe-eval'));
  const nonce=policy.match(/'nonce-([^']+)'/)[1];assert.notEqual(nonce,previousNonce);previousNonce=nonce;
  assert.equal(headers['x-frame-options'],'DENY');assert.equal(headers['x-content-type-options'],'nosniff');assert.equal(headers['referrer-policy'],'no-referrer');assert.match(headers['strict-transport-security'],/max-age=/);
  assert.match(headers['cache-control'],/no-store/);
  assert.deepEqual(await page.evaluate(()=>window.__cspViolations),[]);
  assert.equal(await page.evaluate(()=>[...document.scripts].every(script=>script.nonce.length>0)),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  checks.push(path+': nonce CSP, headers, hydration, 320px');
 }
 // Tamper with parser-delivered HTML. DevTools-evaluated code is trusted browser
 // instrumentation and is not a valid simulation of an untrusted HTML injection.
 await page.route('**/loyalty',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('</head>','<script>window.__injectedSecurityProbe=true</script></head>')});});
 await page.goto(base+'/loyalty',{waitUntil:'networkidle'});
 assert.equal(await page.evaluate(()=>window.__injectedSecurityProbe),undefined);
 assert.ok((await page.evaluate(()=>window.__cspViolations)).includes('script-src-elem'));checks.push('Unnonced injected script blocked');
 const origin=new URL(base).origin;
 for(const test of [
  {path:'/api/auth',method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:'{}',status:403},
  {path:'/api/auth',method:'POST',headers:{origin,'content-type':'text/plain'},body:'{}',status:415},
  {path:'/api/auth',method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'signout',admin:true}),status:400},
  {path:'/api/auth',method:'POST',headers:{origin,'content-type':'application/json'},body:'{',status:400},
  {path:'/api/auth',method:'POST',headers:{origin,'content-type':'application/json'},body:' '.repeat(8193),status:413},
  {path:'/api/manifest?kind=ticket&kind=guest',status:400},
  {path:'/api/ticket?access=invalid',status:404},
  {path:'/api/creator',status:401},{path:'/api/staff',status:401},{path:'/api/jobs',status:401},
 ]){
  const response=await context.request.fetch(base+test.path,{method:test.method||'GET',headers:test.headers,data:test.body});assert.equal(response.status(),test.status,test.path);assert.ok(!JSON.stringify(await response.json()).includes('stack'));checks.push((test.method||'GET')+' '+test.path+': '+test.status);
 }
 assert.deepEqual(errors,[]);mkdirSync('artifacts/security',{recursive:true});writeFileSync('artifacts/security/browser.json',JSON.stringify({checks,errors,note:'Local production build; anonymous endpoints, no hosted mail/auth or real customer mutations.'},null,2));console.log(JSON.stringify({checks,errors}));
}finally{await browser.close();}
