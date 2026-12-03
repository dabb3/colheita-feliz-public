import assert from 'node:assert/strict';

// Runs only in the isolated review page; no accounts, API commands or saves.
function installProbe() {
  const canvas = document.querySelector('#farm'), context = canvas.getContext('2d');
  const realNow = performance.now.bind(performance), OriginalDate = Date, matchMedia = window.matchMedia.bind(window);
  const probe = window.__animalHalos = {time: 0, hour: 13, reduced: null, draws: [], costs: [], start: 0, end: 0, errors: []};
  window.addEventListener('error', event => probe.errors.push(event.message));
  Object.defineProperty(performance, 'now', {configurable: true, value: () => probe.time});
  window.Date = class extends OriginalDate {
    constructor(...args) { super(...(args.length ? args : [2026, 10, 28, probe.hour])); }
    static now() { return new OriginalDate(2026, 10, 28, probe.hour).getTime(); }
  };
  window.matchMedia = query => query.includes('prefers-reduced-motion') && probe.reduced !== null
    ? {matches: probe.reduced} : matchMedia(query);
  const clear = context.clearRect.bind(context), draw = context.drawImage.bind(context);
  context.clearRect = (...args) => {
    if (probe.start && probe.costs.length < 120) probe.costs.push(probe.end - probe.start);
    probe.draws = []; probe.start = realNow();
    return clear(...args);
  };
  context.drawImage = (image, ...args) => {
    probe.draws.push({path: image.src ?? 'canvas', args, color: context.shadowColor.replaceAll(' ', ''), blur: context.shadowBlur});
    const result = draw(image, ...args); probe.end = realNow(); return result;
  };
  return true;
}

const snapshotScript = `const p=window.__animalHalos,c=document.querySelector('#farm').getContext('2d');
return {draws:p.draws,costs:p.costs,errors:p.errors,blur:c.shadowBlur,color:c.shadowColor,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches};`;

async function waitFor(check, label) {
  const end = Date.now() + 20_000;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Animal halo review timed out: ${label}`);
}

export async function verifyAnimalHalos(driver, url) {
  const evidence = [];
  for (const status of ['ready', 'hungry']) {
    await driver.open(`${url}/?${status}=1`);
    await driver.execute(`return (${installProbe.toString()})();`);
    await driver.reducedMotion(false);
    const color = status === 'ready' ? 'rgba(32,255,64,0.95)' : 'rgba(255,32,32,0.95)';
    for (const [pose, time, hour, path] of [
      ['standing', 0, 13, /galinha\/galinha\.png$/],
      ['walking', 700, 13, /galinha\/galinha-andando\.png$/],
      ['sleeping', 700, 22, /galinha\/galinha-dormindo\.png$/],
    ]) {
      await driver.execute('Object.assign(window.__animalHalos,{time:arguments[0],hour:arguments[1],costs:[],start:0});', [time, hour]);
      await waitFor(async () => {
        const sample = await driver.execute(snapshotScript);
        return sample.draws.some(draw => path.test(draw.path) && draw.color === color)
          && sample.draws.some(draw => draw.path === 'canvas' && draw.color === color)
          && sample.draws.filter(draw => draw.blur > 0).length >= (status === 'hungry' ? 30 : 20);
      }, `${status} ${pose}`);
      // Exclude image decoding and first-use sprite trimming from the steady render sample.
      await driver.execute('Object.assign(window.__animalHalos,{costs:[],start:0});');
      const sample = await waitFor(async () => {
        const sample = await driver.execute(snapshotScript);
        return sample.costs.length >= 20 && sample;
      }, `${status} ${pose} render sample`);
      assert.ok(sample.draws.some(draw => draw.path === 'canvas' && draw.color === color), 'Hive uses the same status halo');
      assert.ok(sample.draws.filter(draw => draw.blur > 0).every(draw => draw.color === color), 'No halo with another status color');
      assert.ok(sample.draws.filter(draw => draw.blur > 0).length >= (status === 'hungry' ? 30 : 20), 'All economic animals render together');
      assert.equal(sample.blur, 0, 'Canvas shadow does not leak to later draws');
      assert.deepEqual(sample.errors, []);
      const costs = sample.costs.filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
      assert.ok(costs.length >= 20, 'Collect warmed render costs with all animals');
      evidence.push({status, pose, frames: costs.length, renderP50Ms: costs[Math.floor(costs.length * .5)], renderP95Ms: costs[Math.floor(costs.length * .95)]});
      await driver.screenshot(`${status}-${pose}`);
    }
    const blurAt = async time => {
      await driver.execute('Object.assign(window.__animalHalos,{time:arguments[0],hour:13,costs:[],start:0});', [time]);
      return waitFor(async () => {
        const sample = await driver.execute(snapshotScript);
        return sample.costs.length >= 2 && sample.draws.find(draw => /vaca\/vaca[^/]*\.png$/.test(draw.path) && draw.color === color)?.blur;
      }, `${status} pulse at ${time}`);
    };
    assert.notEqual(await blurAt(400), await blurAt(1200), 'Normal motion pulses');
    await driver.reducedMotion(true);
    assert.equal((await driver.execute(snapshotScript)).reduced, true);
    assert.equal(await blurAt(400), await blurAt(1200), 'Reduced motion keeps the halo still');
    await driver.screenshot(`${status}-reduced-motion`);
  }
  // This same geometry check runs in Playwright and the real Safari iOS Simulator.
  for (const [time, hour, pose, footX, footY, headY] of [
    [0, 13, 'closed', 125, 927, 219],
    [4000, 13, 'open', 490, 941, 239],
    [8000, 13, 'closed', 125, 927, 219],
    [12000, 13, 'open', 490, 941, 239],
    [12000, 22, 'night', 660, 1154, null],
  ]) {
    await driver.execute('Object.assign(window.__animalHalos,{time:arguments[0],hour:arguments[1],costs:[],start:0});', [time, hour]);
    const suffix = pose === 'open' ? 'pavao-aberto.png' : pose === 'night' ? 'pavao-dormindo.png' : 'pavao.png';
    const draw = await waitFor(async () => {
      const sample = await driver.execute(snapshotScript);
      assert.deepEqual(sample.errors, []);
      return sample.draws.find(draw => draw.path.endsWith(`/pavao/${suffix}`));
    }, `peacock ${pose} at ${time}`);
    const [sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height] = draw.args;
    const projectedX = x + (footX - sourceX) * width / sourceWidth;
    const projectedY = y + (footY - sourceY) * height / sourceHeight;
    assert.ok(Math.abs(projectedX - 1020) < 1e-6, 'Peacock feet keep the same horizontal anchor');
    assert.ok(Math.abs(projectedY - 280) < 1e-6, 'Peacock feet keep the same vertical anchor');
    if (headY !== null) assert.ok(Math.abs(y + (headY - sourceY) * height / sourceHeight - 200) < 1e-6, 'Peacock blue head keeps the same height');
    evidence.push({animal: 'pavao', pose, time, feet: {x: projectedX, y: projectedY}, width, height});
    if (time < 8000 || pose === 'night') await driver.screenshot(`peacock-${pose}`);
  }
  return evidence;
}
