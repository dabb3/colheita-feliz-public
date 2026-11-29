import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {
  DEFAULT_DECORATION,
  DOG_HOUSE_DECORATIONS,
  FENCE_DECORATIONS,
  MAIN_HOUSE_DECORATIONS,
  MUNDO_DOS_DOCES,
  clearVisualTestFixtures,
  dogHousePath,
  fencePaths,
  hasVisualDecoration,
  installVisualTestFixtures,
  mainHousePath,
} from '../src/decoration-catalog.ts';

const PUBLIC = new URL('../../web/public/assets/', import.meta.url);
const BUILT = new URL('../../assets/', import.meta.url);

function assetExists(path: string) {
  return existsSync(new URL(path, PUBLIC)) || existsSync(new URL(path, BUILT));
}

test('visual catalog exposes classic and Mundo dos Doces with real files',()=>{
 assert.equal(MAIN_HOUSE_DECORATIONS.length,2);
 assert.equal(DOG_HOUSE_DECORATIONS.length,2);
 assert.equal(FENCE_DECORATIONS.length,2);
 assert.equal(MAIN_HOUSE_DECORATIONS[0].id,DEFAULT_DECORATION);
 assert.equal(MAIN_HOUSE_DECORATIONS[1].id,MUNDO_DOS_DOCES);
 assert.equal(mainHousePath('default'),'classic/buildings/main-house.png');
 assert.equal(dogHousePath('default'),'classic/buildings/dog-house.png');
 assert.deepEqual(fencePaths('default'),{post:'classic/fence/mourao.png',rail:'classic/fence/trilho.png'});
 assert.equal(mainHousePath(MUNDO_DOS_DOCES),'classic/decorations/mundo_dos_doces/main-house.png');
 assert.equal(dogHousePath(MUNDO_DOS_DOCES),'classic/decorations/mundo_dos_doces/dog-house.png');
 assert.deepEqual(fencePaths(MUNDO_DOS_DOCES),{
  post:'classic/decorations/mundo_dos_doces/fence-post.png',
  rail:'classic/decorations/mundo_dos_doces/fence-rail.png',
 });
 for (const path of [
  mainHousePath('default'),
  dogHousePath('default'),
  fencePaths('default').post,
  fencePaths('default').rail,
  mainHousePath(MUNDO_DOS_DOCES),
  dogHousePath(MUNDO_DOS_DOCES),
  fencePaths(MUNDO_DOS_DOCES).post,
  fencePaths(MUNDO_DOS_DOCES).rail,
 ]) assert.ok(assetExists(path),path);
 assert.ok(!MAIN_HOUSE_DECORATIONS.some(item=>item.id.includes('ref')||item.id.startsWith('test_')));
 assert.ok(hasVisualDecoration('MAIN_HOUSE', MUNDO_DOS_DOCES));
 assert.ok(hasVisualDecoration('DOG_HOUSE', MUNDO_DOS_DOCES));
 assert.ok(hasVisualDecoration('FENCE', MUNDO_DOS_DOCES));
});

test('unknown or missing decoration ids fall back to classic paths without inventing files',()=>{
 for (const id of [undefined,null,'','natal','main_house_ref','test_main_house','../x']) {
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
  assert.equal(MAIN_HOUSE_DECORATIONS.length,2);
  assert.ok(hasVisualDecoration('MAIN_HOUSE', MUNDO_DOS_DOCES));
 }finally{clearVisualTestFixtures();}
 assert.equal(hasVisualDecoration('MAIN_HOUSE','test_main_house'),false);
});
