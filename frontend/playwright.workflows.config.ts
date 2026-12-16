import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: '**/workflows.spec.ts',
  use: {...base.use,actionTimeout:15000},
  webServer: (Array.isArray(base.webServer) ? base.webServer : []).map((server,index)=>
    index===0 ? {...server,command:server.command+' --review'} : server),
});
