import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e', testMatch: 'creator-pricing.spec.ts', workers: 1,
  outputDir: 'artifacts/pricing/results', reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3033', screenshot: 'only-on-failure' },
  projects: [
    {name:'chromium',use:{browserName:'chromium',viewport:{width:1280,height:900}}},
    {name:'webkit-phone',use:{browserName:'webkit',viewport:{width:320,height:667},isMobile:true,hasTouch:true}},
  ],
  webServer: { command:'node scripts/pricing-e2e-server.mjs',url:'http://127.0.0.1:3033/auth',reuseExistingServer:false,timeout:60000 },
});
