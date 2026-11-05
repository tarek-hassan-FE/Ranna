import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/e2e',testIgnore:'creator-pricing.spec.ts',fullyParallel:true,forbidOnly:!!process.env.CI,
 retries:0,workers:process.env.CI?2:2,timeout:30000,globalTimeout:600000,
 expect:{timeout:7000},outputDir:'artifacts/e2e/results',
 reporter:[['list'],['html',{outputFolder:'artifacts/e2e/report',open:'never'}]],
 use:{baseURL:'https://127.0.0.1:3011',ignoreHTTPSErrors:true,serviceWorkers:'block',trace:'retain-on-failure',screenshot:'only-on-failure',video:'retain-on-failure'},
 projects:[
  {name:'chromium-ar-phone',metadata:{language:'ar'},use:{browserName:'chromium',viewport:{width:390,height:844},isMobile:true,hasTouch:true}},
  {name:'chromium-en-phone',metadata:{language:'en'},use:{browserName:'chromium',viewport:{width:390,height:844},isMobile:true,hasTouch:true}},
  {name:'chromium-en-desktop',metadata:{language:'en'},use:{browserName:'chromium',viewport:{width:1280,height:900}}},
  {name:'webkit-ar-small-phone',metadata:{language:'ar'},use:{browserName:'webkit',viewport:{width:320,height:667},isMobile:true,hasTouch:true}},
 ],
 webServer:{command:'node scripts/e2e-server.mjs',url:'https://127.0.0.1:3011/auth',ignoreHTTPSErrors:true,reuseExistingServer:false,timeout:60000},
});
