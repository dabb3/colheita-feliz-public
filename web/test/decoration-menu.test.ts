import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearVisualTestFixtures,
  installVisualTestFixtures,
} from '../src/decoration-catalog.ts';
import {
  buildingDecorationItems,
  decorationTabLabel,
  decorationTabShortLabel,
} from '../src/decoration-menu.ts';
import type { Farm } from '../src/types.ts';

function farm(partial: Partial<Farm> = {}): Farm {
  return {
    owner: 'alice',
    name: 'Alice',
    revision: '1',
    level: 1,
    coins: '1000000',
    greenCoins: '0',
    tiles: [],
    animals: [],
    ...partial,
  } as Farm;
}

test('tab labels cover the four Decorações categories', () => {
  assert.equal(decorationTabLabel('background'), 'Cenários');
  assert.equal(decorationTabLabel('MAIN_HOUSE'), 'Casas');
  assert.equal(decorationTabLabel('DOG_HOUSE'), 'Casas do cachorro');
  assert.equal(decorationTabLabel('FENCE'), 'Cercas');
  assert.equal(decorationTabShortLabel('DOG_HOUSE'), 'Casinhas');
  assert.equal(decorationTabShortLabel('MAIN_HOUSE'), 'Casas');
});

test('empty or missing catalog still exposes the free classic item as active', () => {
  for (const category of ['MAIN_HOUSE', 'DOG_HOUSE', 'FENCE'] as const) {
    const items = buildingDecorationItems(undefined, category);
    assert.equal(items.length, 1);
    assert.equal(items[0].id, 'default');
    assert.equal(items[0].classic, true);
    assert.equal(items[0].owned, true);
    assert.equal(items[0].active, true);
    assert.equal(items[0].preview.kind === 'fence', category === 'FENCE');
  }
});

test('reference and unavailable paid ids stay hidden unless already owned', () => {
  const catalog = [
    { id: 'main_house_ref', category: 'MAIN_HOUSE' as const, name: 'Casa ref', price: '750000', currency: 'GOLD', available: false, classic: false },
    { id: 'ghost', category: 'MAIN_HOUSE' as const, name: 'Fantasma', price: '1', currency: 'GOLD', available: false, classic: false },
    { id: 'default', category: 'MAIN_HOUSE' as const, name: 'Clássica', price: '0', currency: 'GOLD', available: true, classic: true },
  ];
  assert.deepEqual(buildingDecorationItems(farm({ decorationCatalog: catalog }), 'MAIN_HOUSE').map((item) => item.id), ['default']);
  const owned = buildingDecorationItems(farm({
    decorationCatalog: catalog,
    ownedMainHouseIds: ['default', 'main_house_ref'],
    activeMainHouseId: 'main_house_ref',
  }), 'MAIN_HOUSE');
  assert.deepEqual(owned.map((item) => item.id), ['default', 'main_house_ref']);
  assert.equal(owned[1].owned, true);
  assert.equal(owned[1].available, false);
  assert.equal(owned[1].active, true);
  assert.equal(owned[1].preview.kind, 'building');
});

test('unknown owned ids keep ownership with classic visual fallback', () => {
  const items = buildingDecorationItems(farm({
    ownedDogHouseIds: ['default', 'legacy_unknown'],
    activeDogHouseId: 'legacy_unknown',
  }), 'DOG_HOUSE');
  assert.deepEqual(items.map((item) => item.id), ['default', 'legacy_unknown']);
  assert.equal(items[1].owned, true);
  assert.equal(items[1].available, false);
  assert.equal(items[1].active, true);
  assert.equal(items[1].preview.kind, 'building');
  assert.equal(items[1].preview.kind === 'building' && items[1].preview.path, 'classic/buildings/dog-house.png');
});

test('visual test fixtures expose purchasable packs without shipping them in production lists', () => {
  installVisualTestFixtures();
  try {
    const bare = buildingDecorationItems(farm({
      coins: '100',
      decorationCatalog: [
        { id: 'test_fence', category: 'FENCE', name: 'Cerca teste', price: '350000', currency: 'GOLD', available: true, classic: false },
      ],
    }), 'FENCE');
    assert.deepEqual(bare.map((item) => item.id), ['default', 'test_fence']);
    assert.equal(bare[1].owned, false);
    assert.equal(bare[1].available, true);
    assert.equal(bare[1].preview.kind, 'fence');
    assert.equal(bare[1].preview.kind === 'fence' && bare[1].preview.post, 'classic/fence/mourao.png');
  } finally {
    clearVisualTestFixtures();
  }
  assert.deepEqual(buildingDecorationItems(farm({
    decorationCatalog: [
      { id: 'test_fence', category: 'FENCE', name: 'Cerca teste', price: '350000', currency: 'GOLD', available: true, classic: false },
    ],
  }), 'FENCE').map((item) => item.id), ['default']);
});

test('old snapshots without decoration fields stay classic-only', () => {
  const items = buildingDecorationItems(farm({
    activeBackgroundId: 'inverno',
    ownedBackgroundIds: ['default', 'inverno'],
  }), 'MAIN_HOUSE');
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'default');
  assert.equal(items[0].active, true);
});
