/**
 * Closed whitelist of farm building/fence decorations for the web client.
 * Paths are explicit; never derive a file path from a raw server id.
 * Prices, ownership and availability stay on the server catalog.
 *
 * Future paid collections ship under:
 *   classic/decorations/<collection>/main-house.png
 *   classic/decorations/<collection>/dog-house.png
 *   classic/decorations/<collection>/fence-post.png
 *   classic/decorations/<collection>/fence-rail.png
 * and enter these lists only after official assets exist.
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

/** Reference pixel sizes for official web assets (owner-supplied later). */
export const DECORATION_PIXEL_SIZE = {
  MAIN_HOUSE: { width: 600, height: 400 },
  DOG_HOUSE: { width: 320, height: 213 },
  FENCE_POST: { width: 64, height: 240 },
  FENCE_RAIL: { width: 256, height: 34 },
} as const;

export const MAIN_HOUSE_DECORATIONS: readonly BuildingDecoration[] = [
  { id: DEFAULT_DECORATION, category: "MAIN_HOUSE", path: "classic/buildings/main-house.png" },
];

export const DOG_HOUSE_DECORATIONS: readonly BuildingDecoration[] = [
  { id: DEFAULT_DECORATION, category: "DOG_HOUSE", path: "classic/buildings/dog-house.png" },
];

export const FENCE_DECORATIONS: readonly FenceDecoration[] = [
  {
    id: DEFAULT_DECORATION,
    category: "FENCE",
    post: "classic/fence/mourao.png",
    rail: "classic/fence/trilho.png",
  },
];

export function mainHouseDecoration(id?: string | null): BuildingDecoration {
  return MAIN_HOUSE_DECORATIONS.find((item) => item.id === id) ?? MAIN_HOUSE_DECORATIONS[0];
}

export function dogHouseDecoration(id?: string | null): BuildingDecoration {
  return DOG_HOUSE_DECORATIONS.find((item) => item.id === id) ?? DOG_HOUSE_DECORATIONS[0];
}

export function fenceDecoration(id?: string | null): FenceDecoration {
  return FENCE_DECORATIONS.find((item) => item.id === id) ?? FENCE_DECORATIONS[0];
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
