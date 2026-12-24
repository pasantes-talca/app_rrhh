import {defineConfig} from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,testIgnore:[],testMatch:'**/personal-requests-roles.spec.ts',
  webServer:(Array.isArray(base.webServer)?base.webServer:[]).map((server,index)=>
    index===0?{...server,command:server.command+' --historical-account'}:server),
});
