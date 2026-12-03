import {defineConfig, devices} from '@playwright/test';
import config from './playwright.halos.config.ts';

export default defineConfig({
 ...config,
 testMatch: 'peacock.spec.ts',
 outputDir: 'test-results/peacock',
 reporter: [['list'], ['html', {outputFolder:'test-results/peacock-report',open:'never'}]],
 projects: [...config.projects!, {name:'chromium-mobile',use:{...devices['Pixel 7'],browserName:'chromium'}}],
});
