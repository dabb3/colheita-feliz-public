import type { Animal, AnimalType, Crop, Farm, Tile } from "./types.ts";
import { backgroundPath } from "./background-catalog.ts";

export function seedArtPath(stem:string):string {
  return `classic/crops/seeds/${stem==='mini-bis'?'semente-mini-bis':`semente_${stem}`}.png`;
}
/** Seeds the player actually holds, in catalog order; the bag is an inventory, not the shop. */
export function ownedSeeds<T extends { id: string }>(crops: T[], counts: Record<string, number> | undefined): T[] {
  return crops.filter((crop) => {
    const count = counts?.[crop.id];
    return Number.isInteger(count) && (count as number) > 0;
  });
}

/** Keeps the chosen seed while it is in stock; otherwise falls back to the first one held. */
export function seedSelection(crops: { id: string }[], counts: Record<string, number> | undefined, selected: string): string {
  const owned = ownedSeeds(crops, counts);
  return owned.some((crop) => crop.id === selected) ? selected : owned[0]?.id ?? selected;
}

export function christmasActive(now:Date):boolean {
  const time=now.getTime();return time>=Date.parse('2026-11-06T03:00:00Z')&&time<Date.parse('2027-01-01T03:00:00Z');
}
/** Background of the farm on screen: its pack (classic when unknown) for the viewer's local period. No Christmas art. */
export function backgroundArtPath(period:'day'|'sunset'|'night',packId?:string|null):string {
  return backgroundPath(packId,period);
}
export function musicArtPath(period:'day'|'sunset'|'night',now:Date):string {
  return christmasActive(now)?`musica-evento-natal-${period==='night'?'noite':'dia-e-por-do-sol'}.mp3`:period==='night'?'noite.mp3':'farm_loop.mp3';
}

export function animalSaleOffer(type:AnimalType,vip:boolean):string {
  if(type.kind==='PROTECTOR')return 'Sem revenda';
  const quotes=['GOLD','GREEN'].flatMap(currency=>{const p=type.salePrices?.[currency];return p?[`${((vip?p.vipTenths:p.commonTenths)/10).toFixed(1).replace('.',',')} ${currency==='GOLD'?'ouro':'verdes'}`]:[];});
  return quotes.length?`Venda: ${quotes.join(' · ')}`:'';
}
export function animalOwnedSale(animal:Animal):string {
  if(animal.saleQuote===undefined||!animal.saleCurrency)return '';
  return `Venda: ${animal.saleQuote.replace('.',',')} ${animal.saleCurrency==='GOLD'?'ouro':'verdes'}`;
}
type Point = { x: number; y: number };
type SceneTransform = { scaleX: number; scaleY: number; offsetX: number; offsetY: number };
export function sceneTransform(width: number, height: number): SceneTransform {
  const scale = Math.max(0, Math.min(width / 1600, height / 900));
  return {
    scaleX: scale,
    scaleY: scale,
    offsetX: (width - 1600 * scale) / 2,
    offsetY: (height - 900 * scale) / 2,
  };
}
export function cropRemainingAfter(
  tile: Pick<Tile, "state" | "watered" | "paused">,
  remainingSeconds: number,
  elapsedSeconds: number,
) {
  return tile.state !== "GROWING" || !tile.watered || tile.paused
    ? remainingSeconds
    : Math.max(0, remainingSeconds - elapsedSeconds);
}
export function cropNominalRemainingAfter(
  tile: Pick<Tile, "state" | "watered" | "dry" | "paused">,
  nominalRemainingSeconds: number,
  elapsedSeconds: number,
) {
  const rate = tile.state !== "GROWING" || !tile.watered || tile.paused ? 0 : tile.dry ? 0.5 : 1;
  return Math.max(0, nominalRemainingSeconds - elapsedSeconds * rate);
}
export function worldToScreen(point: Point, transform: SceneTransform): Point {
  return {
    x: point.x * transform.scaleX + transform.offsetX,
    y: point.y * transform.scaleY + transform.offsetY,
  };
}
export function screenToWorld(
  point: Point,
  transform: SceneTransform,
): Point | null {
  const { scaleX, scaleY, offsetX, offsetY } = transform;
  if (
    scaleX === 0 ||
    scaleY === 0 ||
    point.x < offsetX ||
    point.y < offsetY ||
    point.x > offsetX + 1600 * scaleX ||
    point.y > offsetY + 900 * scaleY
  )
    return null;
  return {
    x: Math.max(0, Math.min(1600, (point.x - offsetX) / scaleX)),
    y: Math.max(0, Math.min(900, (point.y - offsetY) / scaleY)),
  };
}
export function untilUtcMidnight(serverTime: string) {
  const now = new Date(serverTime),
    midnight = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
    ),
    minutes = Math.max(1, Math.ceil((midnight - now.getTime()) / 60_000)),
    hours = Math.floor(minutes / 60);
  return hours > 0
    ? `${hours} h${minutes % 60 ? String(minutes % 60).padStart(2, "0") : ""}`
    : `${minutes} min`;
}
export function cropGroups(crops: Crop[]) {
  const purchasable = crops.filter((crop) => crop.acquisitionSource !== "LOGIN_REWARD");
  return {
    common: purchasable.filter((crop) => !crop.vipOnly),
    vip: purchasable.filter((crop) => crop.vipOnly),
  };
}
export function soundForAction(action: string, animalReady = false) {
  if (action === "PLOW") return "pa-cavando-terra";
  if (action === "PLANT") return "plant";
  if (action === "FERTILIZE") return "adubo-caindo";
  if (action === "LOVE") return "adubo-amor";
  if (action === "WATER") return "regador";
  if (action === "STEAL") return "furto";
  if (action === "CLAIM_DAILY_ALLOWANCE") return "resgatar-recompensa";
  if (
    action === "HARVEST" ||
    (action === "TEND_ANIMAL" && animalReady)
  )
    return "harvest";
  if (action === "WEED" || action === "PESTICIDE") return "borrifada";
  if (action === "TEND_ANIMAL") return "plant";
  if (action.startsWith("BUY_")) return "buy";
  if (action.startsWith("SELL_")) return "sell";
  return undefined;
}
/**
 * Red halo that follows a hungry animal's silhouette; ready animals use green.
 * It pulses gently and stays still with reduced motion; other statuses have no halo.
 */
export function hungerGlow(status: string, seconds: number, reducedMotion: boolean): { color: string; blur: number } | undefined {
  if (status !== "HUNGRY" && status !== "READY") return undefined;
  const pulse = reducedMotion ? 1 : 0.5 + 0.5 * Math.sin((seconds * 2 * Math.PI) / 1.6);
  return { color: status === "READY" ? "rgba(32, 255, 64, 0.95)" : "rgba(255, 32, 32, 0.95)", blur: Math.round(14 + 8 * pulse) };
}
export function showAnimalProduct(status: string, kind: string, id: string) {
  return (
    status === "READY" &&
    kind === "PRODUCER" &&
    animalProductPath(id) !== undefined
  );
}
export function animalProductPath(id: string) {
  if (id === "galinha" || id === "pato")
    return "classic/animals/ninho-geral/ninho-com-ovos.png";
  if (id === "ovelha") return "classic/animals/ovelha/la-ovelha.png";
  if (id === "vaca") return "classic/animals/vaca/balde-vaca.png";
  return undefined;
}
export function productPath(id: string, status: string) {
  return status === "READY" ? animalProductPath(id) : undefined;
}
export function actionRewardModel(
  before: Pick<Farm, "coins" | "greenCoins" | "currentXp" | "level">,
  after: Pick<Farm, "coins" | "greenCoins" | "currentXp" | "level">,
) {
  const level = after.level ?? before.level ?? 0,
    leveledUp = level > (before.level ?? 0);
  // Balances are decimal strings; toFixed drops binary noise such as 12.3 - 7.3 = 5.000000000000001.
  const gain = (previous: string | undefined, current: string | undefined) =>
    Math.max(0, Number((Number(current ?? 0) - Number(previous ?? 0)).toFixed(8)));
  return {
    coins: gain(before.coins, after.coins),
    greens: gain(before.greenCoins, after.greenCoins),
    xp: leveledUp ? 0 : gain(before.currentXp, after.currentXp),
    level,
    leveledUp,
  };
}
export function cropTooltipModel(
  tile: Tile,
  name: string,
  vipOnly: boolean,
  vipActive: boolean,
  growthDurationSeconds = tile.nominalRemainingSeconds,
) {
  const growthProgress =
    growthDurationSeconds > 0
      ? Math.max(
          0,
          Math.min(1, 1 - tile.nominalRemainingSeconds / growthDurationSeconds),
        )
      : tile.state === "READY"
        ? 1
        : 0;
  const minutes = Math.max(1, Math.ceil(tile.remainingSeconds / 60)),
    hours = Math.floor(minutes / 60);
  const remaining =
    hours >= 24
      ? `${Math.floor(hours / 24)}d ${hours % 24}h`
      : hours > 0
        ? `${hours}h${String(minutes % 60).padStart(2, "0")}`
        : `${minutes} min`;
  const growthText =
    tile.state === "DEAD"
      ? "Planta morta · use a pá"
      : tile.state === "READY"
        ? "Pronta! Use a luvinha"
        : tile.weeds && tile.insects > 0
          ? "Pausado por erva e insetos"
          : tile.weeds
            ? "Pausado pela erva daninha"
            : tile.insects > 0
              ? "Pausado pelos insetos"
              : tile.dry && growthProgress === 0
                ? "Regue para começar"
                : `${remaining}${tile.dry ? " · seca: cresce a 50%" : " restantes"}`;
  const chips: string[] = [];
  if (tile.state === "READY") chips.push("PRONTA!");
  if (tile.weeds) chips.push("PRAGA");
  if (tile.insects > 0)
    chips.push(tile.insects === 1 ? "VERME" : `${tile.insects} VERMES`);
  if (tile.dry && tile.state !== "READY") chips.push("SECA");
  if (tile.protected) chips.push("PROTEGIDA");
  if (!chips.length) chips.push("SAUDÁVEL");
  return {
    title: name,
    seasonText: `${tile.season} / ${tile.seasons} · 1 unidade`,
    seasonProgress:
      tile.seasons > 0
        ? Math.max(0, Math.min(1, tile.season / tile.seasons))
        : 0,
    growthText,
    growthProgress,
    chips: chips.slice(0, 4),
  };
}
export function periodAt(date: Date): "day" | "sunset" | "night" {
  const minute = date.getHours() * 60 + date.getMinutes();
  return minute >= 360 && minute < 1020
    ? "day"
    : minute >= 1020 && minute <= 1110
      ? "sunset"
      : "night";
}
export function tileCenter(column: number, row: number) {
  return { x: 585 + (column - row) * 85, y: 400 + (column + row) * 36 };
}
// Opaque bounds (alpha > 250) in the original 1536 × 1024 terrain sprites; exclude their uneven glow margins.
const terrainBounds = {
  "grama-default": [71, 86, 1394, 841],
  "terra-arada": [53, 124, 1430, 791],
  "terra-molhada": [28, 86, 1480, 852],
  "terra-seca": [44, 93, 1451, 838],
  "terra-destaque": [61, 83, 1425, 838],
} as const;
export function tileArtRect(
  column: number,
  row: number,
  terrain: keyof typeof terrainBounds = "grama-default",
) {
  const p = tileCenter(column, row);
  const [left, top, width, height] = terrainBounds[terrain],
    scaleX = 170 / width,
    scaleY = 72 / height;
  return {
    x: p.x - 85 - left * scaleX,
    y: p.y - 36 - top * scaleY,
    width: 1536 * scaleX,
    height: 1024 * scaleY,
  };
}
/** Source-space landmarks: crown of the blue head to soles, excluding tail and crest. */
export function peacockGeometry(open: boolean, sleep: boolean) {
  if (sleep) return {scale: 52 / 765, footX: 660, footY: 1154};
  return open
    ? {scale: 80 / 702, footX: 490, footY: 941}
    : {scale: 80 / 708, footX: 125, footY: 927};
}
export function animalShadowRect(
  x: number,
  bottom: number,
  width: number,
  footWidth = 1,
) {
  const shadowWidth = width * footWidth * 0.65;
  return {
    x: x - shadowWidth / 2,
    y: bottom,
    rx: shadowWidth / 2,
    ry: (shadowWidth * 0.16) / 2,
  };
}
export function spriteDrawRect(
  anchorX: number,
  bottom: number,
  width: number,
  left: number,
  top: number,
  cropWidth: number,
  cropHeight: number,
  footBottom: number,
  footCenterX: number,
) {
  const scale = width / cropWidth,
    height = scale * cropHeight;
  return {
    x: anchorX - width * footCenterX,
    y: bottom - height * (1 - footBottom),
    width,
    height,
  };
}
export function widthForMatchingHeight(
  width: number,
  spriteWidth: number,
  spriteHeight: number,
  referenceWidth: number,
  referenceHeight: number,
) {
  return width * (referenceHeight / referenceWidth) / (spriteHeight / spriteWidth);
}
export function measureSpriteFootprint(
  imageWidth: number,
  imageHeight: number,
  alphaAt: (x: number, y: number) => number,
) {
  let left = imageWidth,
    right = -1,
    top = imageHeight,
    bottom = -1;
  for (let y = 0; y < imageHeight; y++)
    for (let x = 0; x < imageWidth; x++)
      if (alphaAt(x, y) > 12) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  if (right < left || bottom < top)
    return {
      left: 0,
      top: 0,
      width: imageWidth,
      height: imageHeight,
      footBottom: 0,
      footCenterX: 0.5,
      footWidth: 1,
    };
  const band = Math.max(1, Math.round((bottom - top + 1) * 0.12));
  let footLeft = imageWidth,
    footRight = -1;
  for (let y = bottom - band + 1; y <= bottom; y++)
    for (let x = left; x <= right; x++)
      if (alphaAt(x, y) > 12) {
        footLeft = Math.min(footLeft, x);
        footRight = Math.max(footRight, x);
      }
  const cropWidth = right - left + 1,
    cropHeight = bottom - top + 1;
  return {
    left,
    top,
    width: cropWidth,
    height: cropHeight,
    footBottom: (top + cropHeight - bottom - 1) / cropHeight,
    footCenterX:
      footRight >= footLeft
        ? (footLeft + footRight + 1 - 2 * left) / (2 * cropWidth)
        : 0.5,
    footWidth: (footRight - footLeft + 1) / cropWidth,
  };
}
export function pickTile(
  x: number,
  y: number,
): { column: number; row: number } | null {
  for (let row = 0; row < 5; row++)
    for (let column = 0; column < 6; column++) {
      const p = tileCenter(column, row);
      if (Math.abs(x - p.x) / 85 + Math.abs(y - p.y) / 36 <= 1)
        return { column, row };
    }
  return null;
}
export function animalPath(
  id: string,
  stage: string,
  sleep: boolean,
  walking: boolean,
  open: boolean,
) {
  if (id === "pavao" && open && !sleep)
    return "classic/animals/pavao/pavao-aberto.png";
  // The persisted identifier stays stable for animals already bought before the visual replacement.
  const folder = id === "pombo" ? "pomba" : id === "burro" ? "burrinho" : id === "cachorro-robo" ? "cachorro" : id;
  let stem = folder;
  if (id === "pombo")
    stem = `pomba-${stage === "BABY" ? "bebe" : stage === "YOUNG" ? "jovem" : "adulta"}`;
  if (id === "burro")
    stem = `burrinho${stage === "ADULT" ? "" : stage === "BABY" ? "-bebe" : "-jovem"}`;
  if (id === "porco")
    stem = `porco-${stage === "BABY" ? "bebe" : stage === "YOUNG" ? "jovem" : "adulto"}`;
  if (id === "coelho")
    stem =
      stage === "ADULT"
        ? sleep || walking
          ? "coelho-adulto"
          : "coelho"
        : stage === "BABY"
          ? "coelho-bebe"
          : "coelho-jovem";
  if (id === "cachorro-mastiff") stem = "mastiff";
  if (id === "cabra") stem = sleep || walking ? "cabra-adulta" : "cabra";
  const suffix =
    sleep && id !== "pombo" && id !== "abelha"
      ? "-dormindo"
      : walking && id !== "pombo" && id !== "abelha"
        ? "-andando"
        : "";
  return `classic/animals/${folder}/${stem}${suffix}.png`;
}
export function animalMotion(
  id: string,
  seconds: number,
  sleeping = false,
): {
  dx: number;
  dy: number;
  walking: boolean;
  facingRight: boolean;
  open: boolean;
} {
  if (sleeping) {
    const motion = animalMotion(id, 0);
    return { ...motion, dx: 0, dy: 0, walking: false, open: false };
  }
  if (id === "pombo" || id === "abelha")
    return { dx: 0, dy: 0, walking: false, facingRight: false, open: false };
  if (id === "pavao")
    return {
      dx: 0,
      dy: 0,
      walking: false,
      facingRight: false,
      open: Math.floor(seconds / 4) % 2 !== 0,
    };
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const random = (seed: number) => {
    let value = seed >>> 0;
    value ^= value >>> 16;
    value = Math.imul(value, 0x7feb352d);
    value ^= value >>> 15;
    value = Math.imul(value, 0x846ca68b);
    value ^= value >>> 16;
    return (value >>> 0) / 4294967296;
  };
  const radius = id === "cavalo" ? 36 : 20;
  const destination = (cycle: number) => {
    const angle = random(hash + Math.imul(cycle + 1, 0x9e3779b9)) * Math.PI * 2,
      distance =
        radius * (0.3 + 0.7 * random(hash ^ Math.imul(cycle + 1, 0x85ebca6b)));
    return {
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance * 0.55,
    };
  };
  const cycle = Math.floor(Math.max(0, seconds) / 10),
    elapsed = Math.max(0, seconds) - cycle * 10;
  const from = cycle === 0 ? { x: 0, y: 0 } : destination(cycle - 1),
    to = destination(cycle),
    previous = cycle < 2 ? { x: 0, y: 0 } : destination(cycle - 2);
  const wait =
    cycle === 0
      ? 0.5 + random(hash) * 2.5
      : 2 + random(hash ^ Math.imul(cycle, 0xc2b2ae35)) * 4;
  const duration = Math.hypot(to.x - from.x, to.y - from.y) / 18,
    progress = Math.max(0, Math.min(1, (elapsed - wait) / duration)),
    moving = elapsed >= wait && elapsed < wait + duration;
  const facingRight = moving ? to.x > from.x : from.x > previous.x;
  return {
    dx: from.x + (to.x - from.x) * progress,
    dy: from.y + (to.y - from.y) * progress,
    walking: moving,
    facingRight,
    open: false,
  };
}
export function animalWalkingFrame(id: string, walking: boolean, seconds: number) {
  return id === "cachorro-robo"
    ? walking && Math.floor(seconds * 3) % 2 !== 0
    : walking;
}
export function beeOffset(bee: number, seconds: number) {
  const phase = seconds * 1.4 + bee * 1.7;
  return { x: Math.sin(phase) * 28, y: Math.cos(phase * 1.3) * 12 };
}
export function animalFlip(id: string, facingRight: boolean) {
  const originalRight = [
    "cavalo",
    "cachorro-mastiff",
    "cabra",
    "burro",
    "avestruz",
    "coelho",
  ].includes(id);
  return facingRight !== originalRight;
}
export function animalSoundPath(id:string) {
  return '/assets/sounds/animals/'+(id==='cachorro-robo'?'cachorro-mastiff':id)+'.wav';
}
export function animalLayer(id: string): "back" | "front" {
  const layout = animalLayout[id];
  return animalInsidePen(id) || (layout?.[1] ?? 0) > 450 ? "back" : "front";
}
export function animalInsidePen(id: string) {
  return ["galinha", "pato", "porco", "ovelha", "vaca"].includes(id);
}
export function animationFrame(
  seconds: number,
  frameCount: number,
  frameSeconds: number,
) {
  return Math.floor(Math.max(0, seconds) / frameSeconds) % frameCount;
}
export function cropHeight(stage: number) {
  return 32 + Math.max(1, Math.min(5, stage)) * 16;
}
export const toolShortcutOrder = [
  "CURSOR",
  "PLOW",
  "PLANT",
  "WATER",
  "WEED",
  "PESTICIDE",
  "HARVEST",
  "FERTILIZE",
];
export function gameShortcut(
  key: string,
  visiting = false,
):
  | { action: "tool"; tool: string }
  | { action: "shop" | "deposit" | "missions" | "music" | "effects" | "plots" }
  | undefined {
  if (!visiting && /^[1-8]$/.test(key))
    return { action: "tool", tool: toolShortcutOrder[Number(key) - 1] };
  const actions: Record<
    string,
    "shop" | "deposit" | "missions" | "music" | "effects" | "plots"
  > = {
    b: "shop",
    v: "deposit",
    q: "missions",
    m: "music",
    n: "effects",
    t: "plots",
  };
  const action = actions[key.toLowerCase()];
  // A visit only shows Minha fazenda, Amigos and Presentear, so own-farm panels stay closed.
  if (visiting && action !== "music" && action !== "effects") return undefined;
  return action ? { action } : undefined;
}
export function shortcutPanelState(
  isOpen: boolean,
  currentTitle: string,
  targetTitle: string,
): "close" | "open" {
  return isOpen && currentTitle === targetTitle ? "close" : "open";
}
export function toolbarTrayToggle(
  current: string,
  next: string,
  open: boolean,
) {
  return (
    ["PLANT", "FERTILIZE", "LOVE"].includes(next) && !(current === next && open)
  );
}
/** Small, deterministic pest movements; respect the OS reduced-motion preference. */
export function pestSpriteMotion(kind: "weed" | "worm", seconds: number, tileSeed: number, index = 0, reduced = false): { dx: number; dy: number; angle: number } {
  if (reduced) return { dx: 0, dy: 0, angle: 0 };
  const phase = seconds * (kind === "weed" ? 1.3 : 2.0) + tileSeed * 1.73 + index * 1.9;
  return kind === "weed"
    ? { dx: 0, dy: 0, angle: Math.sin(phase) * (Math.PI / 72) }
    : { dx: Math.sin(phase) * 3, dy: Math.cos(phase * 0.8), angle: Math.sin(phase * 0.7) * 0.055 };
}
export type TileEffect =
  | "plow"
  | "plant"
  | "water"
  | "harvest"
  | "spread-weed"
  | "spread-pest"
  | "weed"
  | "pest"
  | "fertilize";
export function tileEffect(
  previous: Tile | null,
  current: Tile,
): TileEffect | null {
  if (!previous) return null;
  if (previous.state === "GRASS" && current.state === "PLOWED") return "plow";
  if (previous.cropId && !current.cropId && previous.state === "READY")
    return "harvest";
  if (!previous.cropId && current.cropId) return "plant";
  if (previous.dry && !current.dry && !!current.cropId) return "water";
  if (!previous.weeds && current.weeds) return "spread-weed";
  if (previous.insects < current.insects) return "spread-pest";
  if (previous.weeds && !current.weeds) return "weed";
  if (previous.insects > 0 && current.insects === 0) return "pest";
  if (!previous.fertilized && current.fertilized) return "fertilize";
  return null;
}

export function tileCommand(
  tool: string,
  tile: Tile,
  seedId: string,
  fertilizerId: string,
  visiting = false,
): Record<string, string | number> {
  const fields: Record<string, string | number> = {
    action: tool,
    column: tile.column,
    row: tile.row,
  };
  if (visiting) fields.harvestRevision = tile.harvestRevision;
  if (tool === "PLANT") fields.itemId = seedId;
  if (tool === "FERTILIZE" || (visiting && tool === "LOVE"))
    fields.itemId = fertilizerId;
  return fields;
}

/** Ferramentas de limpeza na visita só valem em plantas que mostram a praga correspondente. */
export function visitCleanAvailable(tool: string, tile: Tile) {
  if (tool === "CLEAN_WEEDS") return tile.weeds;
  if (tool === "CLEAN_INSECTS") return tile.insects > 0;
  return false;
}

export function animalStatusText(
  status: string,
  kind: string,
  remainingSeconds: number,
) {
  if (status === "HUNGRY") return "Com fome";
  if (status === "READY")
    return kind === "GROWING"
      ? "Adulto pronto para venda"
      : "Pronto para recolher";
  if (
    status === "PROTECTING" ||
    (status === "PRODUCING" && kind === "PROTECTOR")
  )
    return "Protegendo";
  const seconds = Math.max(0, remainingSeconds),
    hours = Math.floor(seconds / 3600),
    minutes = Math.floor((seconds % 3600) / 60);
  const time = [
    hours ? `${hours} h` : undefined,
    minutes ? `${minutes} min` : undefined,
  ]
    .filter(Boolean)
    .join(" ");
  return time
    ? `${kind === "GROWING" ? "Crescendo" : "Produzindo"} · ${time}`
    : "Em desenvolvimento";
}

export function animalActionLabel(
  status: string,
  kind: string,
  stage: string,
): string | null {
  if (status === "HUNGRY") return "Alimentar";
  if (status === "READY" && kind === "PRODUCER") return "Recolher produto";
  if (status === "READY" && kind === "GROWING" && stage === "ADULT")
    return "Vender adulto";
  return null;
}
/** Rações do visitante que servem para o animal faminto do amigo; protetores aceitam as duas. */
export function friendFeedOptions(
  kind: string,
  status: string,
  stock: Record<string, number> | undefined,
): ("growth" | "producer")[] {
  if (status !== "HUNGRY") return [];
  const compatible: ("growth" | "producer")[] =
    kind === "PROTECTOR"
      ? ["growth", "producer"]
      : [kind === "PRODUCER" ? "producer" : "growth"];
  return compatible.filter((id) => (stock?.[id] ?? 0) > 0);
}
export function animalClickCommand(
  id: string,
  visiting: boolean,
): { action: "TEND_ANIMAL"; itemId: string } | null {
  return visiting ? null : { action: "TEND_ANIMAL", itemId: id };
}

/** A single unit omits quantity so older APIs, which reject it on BUY_FEED, still accept the purchase. */
export function feedPurchaseCommand(itemId: string, quantity: number): Record<string, string | number> {
  return quantity > 1 ? { action: "BUY_FEED", itemId, quantity } : { action: "BUY_FEED", itemId };
}

// Presentation coordinates only; ownership, stages and eligibility come from the API.
const growthWidths: Record<string, Record<string, number>> = {
  porco: { BABY: 65, YOUNG: 82, ADULT: 105 },
  burro: { BABY: 70, YOUNG: 90, ADULT: 115 },
};

export function animalRenderWidth(id: string, stage: string): number {
  return growthWidths[id]?.[stage] ?? animalLayout[id]?.[2] ?? 0;
}

export const animalLayout: Record<string, [number, number, number]> = {
  galinha: [1170, 425, 62],
  pato: [1350, 350, 48],
  porco: [1480, 325, 125],
  ovelha: [1375, 435, 84],
  vaca: [1515, 455, 145],
  abelha: [1210, 60, 156],
  pombo: [1330, 230, 110],
  coelho: [195, 100, 72],
  burro: [300, 470, 140],
  pavao: [1020, 620, 80],
  avestruz: [1220, 635, 90],
  cabra: [180, 570, 110],
  cavalo: [345, 45, 150],
  "cachorro-robo": [785, 490, 110],
  "cachorro-mastiff": [1430, 60, 135],
};
