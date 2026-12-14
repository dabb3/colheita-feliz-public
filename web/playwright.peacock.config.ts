import {defineConfig, devices} from '@playwright/test';
import config from './playwright.halos.config.ts';

export default defineConfig({
 ...config,
 testMatch: 'peacock.spec.ts',
 outputDir: 'test-results/peacock',
 // WebKit on CI decodes and alpha-trims every animal sprite on first paint; a single
 // page.evaluate has taken over 5 s there, so the default poll timeout is too tight.
 expect: {timeout: 15_000},
 timeout: 60_000,
 reporter: [['list'], ['html', {outputFolder:'test-results/peacock-report',open:'never'}]],
 projects: [...config.projects!, {name:'chromium-mobile',use:{...devices['Pixel 7'],browserName:'chromium'}}],
});
