import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {
  DEFAULT_DECORATION,
  DOG_HOUSE_DECORATIONS,
  FENCE_DECORATIONS,
  MAIN_HOUSE_DECORATIONS,
  PAID_DECORATION_COLLECTIONS,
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

test('visual catalog exposes classic and all six paid collections with real files',()=>{
 assert.deepEqual([...PAID_DECORATION_COLLECTIONS],[
  'floresta_encantada',
  'jardim_oriental',
  'mundo_dos_doces',
  'planeta_alienigena',
  'terra_vulcanica',
  'tropical',
 ]);
 assert.equal(MAIN_HOUSE_DECORATIONS.length,1+PAID_DECORATION_COLLECTIONS.length);
 assert.equal(DOG_HOUSE_DECORATIONS.length,1+PAID_DECORATION_COLLECTIONS.length);
 assert.equal(FENCE_DECORATIONS.length,1+PAID_DECORATION_COLLECTIONS.length);
 assert.equal(MAIN_HOUSE_DECORATIONS[0].id,DEFAULT_DECORATION);
 assert.equal(mainHousePath('default'),'classic/buildings/main-house.png');
 assert.equal(dogHousePath('default'),'classic/buildings/dog-house.png');
 assert.deepEqual(fencePaths('default'),{post:'classic/fence/mourao.png',rail:'classic/fence/trilho.png'});
 for (const id of PAID_DECORATION_COLLECTIONS) {
  assert.equal(mainHousePath(id),`classic/decorations/${id}/main-house.webp`);
  assert.equal(dogHousePath(id),`classic/decorations/${id}/dog-house.webp`);
  assert.deepEqual(fencePaths(id),{
   post:`classic/decorations/${id}/fence-post.png`,
   rail:`classic/decorations/${id}/fence-rail.png`,
  });
  assert.ok(hasVisualDecoration('MAIN_HOUSE', id));
  assert.ok(hasVisualDecoration('DOG_HOUSE', id));
  assert.ok(hasVisualDecoration('FENCE', id));
  for (const path of [mainHousePath(id), dogHousePath(id), fencePaths(id).post, fencePaths(id).rail]) {
   assert.ok(assetExists(path), path);
  }
  assert.ok(!assetExists(`classic/decorations/${id}/main-house.png`), `bundle must not keep ${id} main PNG`);
  assert.ok(!assetExists(`classic/decorations/${id}/dog-house.png`), `bundle must not keep ${id} dog PNG`);
 }
 for (const path of [
  mainHousePath('default'),
  dogHousePath('default'),
  fencePaths('default').post,
  fencePaths('default').rail,
 ]) assert.ok(assetExists(path),path);
 assert.ok(!MAIN_HOUSE_DECORATIONS.some(item=>item.id.includes('ref')||item.id.startsWith('test_')));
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
  assert.equal(MAIN_HOUSE_DECORATIONS.length,1+PAID_DECORATION_COLLECTIONS.length);
  assert.ok(hasVisualDecoration('MAIN_HOUSE', 'mundo_dos_doces'));
 }finally{clearVisualTestFixtures();}
 assert.equal(hasVisualDecoration('MAIN_HOUSE','test_main_house'),false);
});
