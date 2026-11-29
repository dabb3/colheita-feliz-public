import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {
  DEFAULT_DECORATION,
  DOG_HOUSE_DECORATIONS,
  FENCE_DECORATIONS,
  MAIN_HOUSE_DECORATIONS,
  clearVisualTestFixtures,
  dogHousePath,
  fencePaths,
  hasVisualDecoration,
  installVisualTestFixtures,
  mainHousePath,
} from '../src/decoration-catalog.ts';

test('visual catalog exposes only the free classic pack per category with real files',()=>{
 assert.equal(MAIN_HOUSE_DECORATIONS.length,1);
 assert.equal(DOG_HOUSE_DECORATIONS.length,1);
 assert.equal(FENCE_DECORATIONS.length,1);
 assert.equal(MAIN_HOUSE_DECORATIONS[0].id,DEFAULT_DECORATION);
 assert.equal(mainHousePath('default'),'classic/buildings/main-house.png');
 assert.equal(dogHousePath('default'),'classic/buildings/dog-house.png');
 assert.deepEqual(fencePaths('default'),{post:'classic/fence/mourao.png',rail:'classic/fence/trilho.png'});
 for (const path of [
  mainHousePath('default'),
  dogHousePath('default'),
  fencePaths('default').post,
  fencePaths('default').rail,
 ]) assert.ok(existsSync(new URL(`../../assets/${path}`,import.meta.url)),path);
 assert.ok(!MAIN_HOUSE_DECORATIONS.some(item=>item.id.includes('ref')||item.id.startsWith('test_')));
 assert.ok(!FENCE_DECORATIONS.some(item=>item.id==='mundo_dos_doces'));
});

test('unknown or missing decoration ids fall back to classic paths without inventing files',()=>{
 for (const id of [undefined,null,'','natal','main_house_ref','test_main_house','../x','mundo_dos_doces']) {
  assert.equal(mainHousePath(id),'classic/buildings/main-house.png');
  assert.equal(dogHousePath(id),'classic/buildings/dog-house.png');
  assert.deepEqual(fencePaths(id),{post:'classic/fence/mourao.png',rail:'classic/fence/trilho.png'});
  assert.equal(hasVisualDecoration('MAIN_HOUSE', id??''), id===DEFAULT_DECORATION);
 }
});

test('visual test fixtures stay opt-in and never alter the production whitelist',()=>{
 assert.equal(hasVisualDecoration('MAIN_HOUSE','test_main_house'),false);
 installVisualTestFixtures();
 try{
  assert.equal(hasVisualDecoration('MAIN_HOUSE','test_main_house'),true);
  assert.equal(hasVisualDecoration('DOG_HOUSE','test_dog_house'),true);
  assert.equal(hasVisualDecoration('FENCE','test_fence'),true);
  assert.equal(MAIN_HOUSE_DECORATIONS.length,1);
 }finally{clearVisualTestFixtures();}
 assert.equal(hasVisualDecoration('MAIN_HOUSE','test_main_house'),false);
});
