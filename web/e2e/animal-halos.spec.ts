import {test} from '@playwright/test';
import {writeFile} from 'node:fs/promises';
import {verifyAnimalHalos} from './animal-halos.mjs';

test('status halos cover standing, walking, sleeping, hive and reduced motion', async ({page}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const evidence = await verifyAnimalHalos({
    open: (url: string) => page.goto(url),
    execute: (script: string, args: unknown[] = []) => page.evaluate(({script, args}) => new Function(script).apply(null, args), {script, args}),
    reducedMotion: (reduced: boolean) => page.emulateMedia({reducedMotion: reduced ? 'reduce' : 'no-preference'}),
    screenshot: (name: string) => page.screenshot({path: testInfo.outputPath(`${name}.png`)}),
  }, 'http://127.0.0.1:5174');
  const costs = testInfo.outputPath('render-costs.json');
  await writeFile(costs, JSON.stringify({evidence, errors}, null, 2));
  await testInfo.attach('render-costs', {path: costs, contentType: 'application/json'});
  if (errors.length) throw new Error(errors.join('\n'));
});
