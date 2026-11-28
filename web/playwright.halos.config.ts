import {defineConfig} from '@playwright/test';
import config from './playwright.config.ts';

export default defineConfig({
  ...config,
  testMatch: 'animal-halos.spec.ts',
  outputDir: 'halo-test-results',
  reporter: [['list'], ['html', {outputFolder: 'halo-playwright-report', open: 'never'}]],
  webServer: {command: 'npm run review', url: 'http://127.0.0.1:5174', reuseExistingServer: false},
});
