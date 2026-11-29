import type { Farm } from "./types.ts";
import {
  DEFAULT_DECORATION,
  dogHousePath,
  fencePaths,
  hasVisualDecoration,
  mainHousePath,
  type DecorationCategory,
} from "./decoration-catalog.ts";

export type DecorationTab = "background" | DecorationCategory;

export interface DecorationMenuItem {
  id: string;
  name: string;
  category: DecorationCategory;
  price: string;
  currency: "GOLD" | "GREEN";
  available: boolean;
  owned: boolean;
  active: boolean;
  classic: boolean;
  /** Asset path(s) for preview; classic when the visual pack is unknown. */
  preview: { kind: "building"; path: string } | { kind: "fence"; post: string; rail: string };
}

/** Reference placeholders stay out of the shop until owned; server test ids rely on visual whitelist. */
const HIDDEN_UNLESS_OWNED = /_ref$/;

function previewFor(category: DecorationCategory, id: string): DecorationMenuItem["preview"] {
  if (category === "FENCE") {
    const paths = fencePaths(id);
    return { kind: "fence", post: paths.post, rail: paths.rail };
  }
  return {
    kind: "building",
    path: category === "MAIN_HOUSE" ? mainHousePath(id) : dogHousePath(id),
  };
}

function ownedSet(ids: string[] | undefined): Set<string> {
  return new Set(ids?.length ? ids : [DEFAULT_DECORATION]);
}

function activeId(farm: Farm | undefined, category: DecorationCategory): string {
  const value =
    category === "MAIN_HOUSE"
      ? farm?.activeMainHouseId
      : category === "DOG_HOUSE"
        ? farm?.activeDogHouseId
        : farm?.activeFenceId;
  return value && value.length ? value : DEFAULT_DECORATION;
}

function ownedIds(farm: Farm | undefined, category: DecorationCategory): string[] | undefined {
  return category === "MAIN_HOUSE"
    ? farm?.ownedMainHouseIds
    : category === "DOG_HOUSE"
      ? farm?.ownedDogHouseIds
      : farm?.ownedFenceIds;
}

/** Build the carousel list for a building/fence tab from the server catalog + visual whitelist. */
export function buildingDecorationItems(farm: Farm | undefined, category: DecorationCategory): DecorationMenuItem[] {
  const owned = ownedSet(ownedIds(farm, category));
  const active = activeId(farm, category);
  const byId = new Map<string, DecorationMenuItem>();
  const classicName =
    category === "MAIN_HOUSE" ? "Casa clássica" : category === "DOG_HOUSE" ? "Casinha clássica" : "Cerca clássica";
  byId.set(DEFAULT_DECORATION, {
    id: DEFAULT_DECORATION,
    name: classicName,
    category,
    price: "0",
    currency: "GOLD",
    available: true,
    owned: true,
    active: active === DEFAULT_DECORATION,
    classic: true,
    preview: previewFor(category, DEFAULT_DECORATION),
  });
  for (const entry of farm?.decorationCatalog ?? []) {
    if (entry.category !== category) continue;
    if (entry.id === DEFAULT_DECORATION) continue;
    const isOwned = owned.has(entry.id);
    if (HIDDEN_UNLESS_OWNED.test(entry.id) && !isOwned) continue;
    if (!entry.available && !isOwned) continue;
    if (!hasVisualDecoration(category, entry.id) && !isOwned) continue;
    byId.set(entry.id, {
      id: entry.id,
      name: entry.name,
      category,
      price: entry.price,
      currency: entry.currency === "GREEN" ? "GREEN" : "GOLD",
      available: entry.available,
      owned: isOwned,
      active: active === entry.id,
      classic: !!entry.classic,
      preview: previewFor(category, entry.id),
    });
  }
  for (const id of owned) {
    if (byId.has(id)) continue;
    byId.set(id, {
      id,
      name: id,
      category,
      price: "0",
      currency: "GOLD",
      available: false,
      owned: true,
      active: active === id,
      classic: id === DEFAULT_DECORATION,
      preview: previewFor(category, id),
    });
  }
  const order = [DEFAULT_DECORATION, ...[...byId.keys()].filter((id) => id !== DEFAULT_DECORATION).sort()];
  return order.map((id) => byId.get(id)!);
}

export function decorationTabLabel(tab: DecorationTab): string {
  return tab === "background"
    ? "Cenários"
    : tab === "MAIN_HOUSE"
      ? "Casas"
      : tab === "DOG_HOUSE"
        ? "Casas do cachorro"
        : "Cercas";
}

/** Compact mobile label; keep the full name in aria-label / decorationTabLabel. */
export function decorationTabShortLabel(tab: DecorationTab): string {
  return tab === "DOG_HOUSE" ? "Casinhas" : decorationTabLabel(tab);
}
