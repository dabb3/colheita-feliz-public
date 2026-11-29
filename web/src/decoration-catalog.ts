/**
 * Closed whitelist of farm building/fence decorations for the web client.
 * Paths are explicit; never derive a file path from a raw server id.
 * Prices, ownership and availability stay on the server catalog.
 *
 * Paid collections ship under:
 *   classic/decorations/<collection>/main-house.webp
 *   classic/decorations/<collection>/dog-house.webp
 *   classic/decorations/<collection>/fence-post.png
 *   classic/decorations/<collection>/fence-rail.png
 * Houses use WebP lossless (`cwebp -lossless -exact`); PNG masters live outside
 * the web bundle in assets/designer-originals/decorations/.
 */
export type DecorationCategory = "MAIN_HOUSE" | "DOG_HOUSE" | "FENCE";

export const DEFAULT_DECORATION = "default";

export interface BuildingDecoration {
  id: string;
  category: "MAIN_HOUSE" | "DOG_HOUSE";
  path: string;
}

export interface FenceDecoration {
  id: string;
  category: "FENCE";
  post: string;
  rail: string;
}

/** Delivered designer pixel sizes (web scale is controlled by the renderer). */
export const DECORATION_PIXEL_SIZE = {
  MAIN_HOUSE: { width: 1536, height: 1024 },
  DOG_HOUSE: { width: 1536, height: 1024 },
  FENCE_POST: { width: 64, height: 240 },
  FENCE_RAIL: { width: 256, height: 34 },
} as const;

/** Stable paid collection ids shared with the server catalog. */
export const PAID_DECORATION_COLLECTIONS = [
  "floresta_encantada",
  "jardim_oriental",
  "mundo_dos_doces",
  "planeta_alienigena",
  "terra_vulcanica",
  "tropical",
] as const;

export type PaidDecorationCollection = (typeof PAID_DECORATION_COLLECTIONS)[number];

/** @deprecated Prefer PAID_DECORATION_COLLECTIONS; kept for existing imports. */
export const MUNDO_DOS_DOCES = "mundo_dos_doces";

function building(id: string, category: "MAIN_HOUSE" | "DOG_HOUSE"): BuildingDecoration {
  if (id === DEFAULT_DECORATION) {
    const file = category === "MAIN_HOUSE" ? "main-house.png" : "dog-house.png";
    return { id, category, path: `classic/buildings/${file}` };
  }
  const file = category === "MAIN_HOUSE" ? "main-house.webp" : "dog-house.webp";
  return { id, category, path: `classic/decorations/${id}/${file}` };
}

function fence(id: string): FenceDecoration {
  if (id === DEFAULT_DECORATION) {
    return { id, category: "FENCE", post: "classic/fence/mourao.png", rail: "classic/fence/trilho.png" };
  }
  return {
    id,
    category: "FENCE",
    post: `classic/decorations/${id}/fence-post.png`,
    rail: `classic/decorations/${id}/fence-rail.png`,
  };
}

export const MAIN_HOUSE_DECORATIONS: readonly BuildingDecoration[] = [
  building(DEFAULT_DECORATION, "MAIN_HOUSE"),
  ...PAID_DECORATION_COLLECTIONS.map((id) => building(id, "MAIN_HOUSE")),
];

export const DOG_HOUSE_DECORATIONS: readonly BuildingDecoration[] = [
  building(DEFAULT_DECORATION, "DOG_HOUSE"),
  ...PAID_DECORATION_COLLECTIONS.map((id) => building(id, "DOG_HOUSE")),
];

export const FENCE_DECORATIONS: readonly FenceDecoration[] = [
  fence(DEFAULT_DECORATION),
  ...PAID_DECORATION_COLLECTIONS.map((id) => fence(id)),
];

/** Test-only visual packs reuse classic art; production never installs them. */
let testMain: BuildingDecoration[] = [];
let testDog: BuildingDecoration[] = [];
let testFence: FenceDecoration[] = [];

export function installVisualTestFixtures(): void {
  testMain = [{ id: "test_main_house", category: "MAIN_HOUSE", path: "classic/buildings/main-house.png" }];
  testDog = [{ id: "test_dog_house", category: "DOG_HOUSE", path: "classic/buildings/dog-house.png" }];
  testFence = [{
    id: "test_fence",
    category: "FENCE",
    post: "classic/fence/mourao.png",
    rail: "classic/fence/trilho.png",
  }];
}

export function clearVisualTestFixtures(): void {
  testMain = [];
  testDog = [];
  testFence = [];
}

function mainList(): BuildingDecoration[] { return [...MAIN_HOUSE_DECORATIONS, ...testMain]; }
function dogList(): BuildingDecoration[] { return [...DOG_HOUSE_DECORATIONS, ...testDog]; }
function fenceList(): FenceDecoration[] { return [...FENCE_DECORATIONS, ...testFence]; }

export function mainHouseDecoration(id?: string | null): BuildingDecoration {
  return mainList().find((item) => item.id === id) ?? MAIN_HOUSE_DECORATIONS[0];
}

export function dogHouseDecoration(id?: string | null): BuildingDecoration {
  return dogList().find((item) => item.id === id) ?? DOG_HOUSE_DECORATIONS[0];
}

export function fenceDecoration(id?: string | null): FenceDecoration {
  return fenceList().find((item) => item.id === id) ?? FENCE_DECORATIONS[0];
}

export function hasVisualDecoration(category: DecorationCategory, id: string): boolean {
  if (category === "MAIN_HOUSE") return mainList().some((item) => item.id === id);
  if (category === "DOG_HOUSE") return dogList().some((item) => item.id === id);
  return fenceList().some((item) => item.id === id);
}

export function mainHousePath(id?: string | null): string {
  return mainHouseDecoration(id).path;
}

export function dogHousePath(id?: string | null): string {
  return dogHouseDecoration(id).path;
}

export function fencePaths(id?: string | null): { post: string; rail: string } {
  const pack = fenceDecoration(id);
  return { post: pack.post, rail: pack.rail };
}
