import type { Farm, Catalog, Tile } from "./types.ts";
import {
  sceneTransform,
  backgroundArtPath,
  christmasActive,
  screenToWorld,
  periodAt,
  tileCenter,
  tileArtRect,
  pickTile,
  animalPath,
  animalWalkingFrame,
  widthForMatchingHeight,
  animalLayout,
  animalRenderWidth,
  peacockGeometry,
  animalShadowRect,
  spriteDrawRect,
  measureSpriteFootprint,
  animalMotion,
  beeOffset,
  animalFlip,
  animalLayer,
  animalInsidePen,
  cropHeight,
  tileEffect,
  pestSpriteMotion,
  showAnimalProduct,
  hungerGlow,
  animalProductPath,
  type TileEffect,
} from "./presentation.ts";
import {
  DEFAULT_DECORATION,
  dogHousePath,
  fencePaths,
  mainHousePath,
} from "./decoration-catalog.ts";

type Sprite = {
  image: HTMLImageElement | HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
  footBottom: number;
  footCenterX: number;
  footWidth: number;
};
/** Read on every frame so turning the OS setting on stops the pulse without a reload. */
function reducedMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
export class Scene {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sprites = new Map<string, Sprite | null>();
  private failedSprites = new Set<string>();
  private lastBackground?: Sprite;
  private lastPeacock?: {sprite: Sprite; width: number; bounds: ReturnType<typeof spriteDrawRect>};
  private farm?: Farm;
  private tileEffects: {
    column: number;
    row: number;
    kind: TileEffect;
    started: number;
  }[] = [];
  private catalog: Catalog;
  private hover: Tile | null = null;
  /** Period plus Christmas state: the background follows only the period, but the music also changes at the event's edges. */
  private mediaKey?: string;
  private onPeriodChange: (period: ReturnType<typeof periodAt>) => void;
  private onTile: (tile: Tile, pointerType?: string) => void;
  private onEmptyTap: () => void;
  private animalHoverTimer?: number;
  private hoveredAnimal?: string;
  /** The click following a touch may be reported as a MouseEvent on iOS Safari. */
  private activePointer?: { type: string; x: number; y: number; pointerId: number; moved: boolean };
  private lastPointerDown?: { type: string; x: number; y: number; time: number; pointerId: number };
  private draggedClick?: { x: number; y: number; expires: number };
  private onHover: (
    tile: Tile | null,
    point: { x: number; y: number } | null,
    pointerType?: string,
  ) => void;
  private animation: number;
  private lastFrame = 0;
  private animate = (time: number) => {
    if (time - this.lastFrame >= 33) {
      this.lastFrame = time;
      this.draw();
    }
    this.animation = window.requestAnimationFrame(this.animate);
  };
  private events = new AbortController();
  constructor(
    canvas: HTMLCanvasElement,
    catalog: Catalog,
    onTile: (tile: Tile, pointerType?: string) => void,
    onAnimal: (id: string, pointerType: string) => void,
    onHover: (
      tile: Tile | null,
      point: { x: number; y: number } | null,
      pointerType?: string,
    ) => void,
    onPeriodChange: (period: ReturnType<typeof periodAt>) => void = () => {},
    onEmptyTap: () => void = () => {},
    onAnimalHover: (id: string | null, point?: { x: number; y: number }) => void = () => {},
    canInspect: () => boolean = () => true,
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.catalog = catalog;
    this.onTile = onTile;
    this.onEmptyTap = onEmptyTap;
    this.onHover = onHover;
    this.onPeriodChange = onPeriodChange;
    canvas.width = 1600;
    canvas.height = 900;
    // mobile.ts clears the bitmap when it grows the backing store; redraw without waiting for rAF.
    canvas.addEventListener("backingstorechange", () => this.draw(), {
      signal: this.events.signal,
    });
    if (typeof window.addEventListener === "function") window.addEventListener(
      "pointerdown",
      () => { this.activePointer = undefined; this.lastPointerDown = undefined; this.draggedClick = undefined; },
      { capture: true, signal: this.events.signal },
    );
    canvas.addEventListener("pointerdown", (e) => {
      this.draggedClick = undefined;
      this.activePointer = { type: e.pointerType || "mouse", x: e.clientX, y: e.clientY, pointerId: e.pointerId, moved: false };
      this.lastPointerDown = { type: e.pointerType || "mouse", x: e.clientX, y: e.clientY, time: performance.now(), pointerId: e.pointerId };
    }, { signal: this.events.signal });
    if (typeof window.addEventListener === "function") window.addEventListener(
      "pointerup",
      (e) => {
        const down = this.activePointer;
        if (down && down.pointerId === e.pointerId && down.moved)
          this.draggedClick = {x: e.clientX, y: e.clientY, expires: performance.now() + 450};
        if (down?.pointerId === e.pointerId) this.activePointer = undefined;
      },
      { signal: this.events.signal },
    );
    if (typeof window.addEventListener === "function") window.addEventListener(
      "pointercancel",
      (e) => {
        const active = this.activePointer;
        if (active && (e.pointerId === undefined || active.pointerId === e.pointerId)) {
          this.activePointer = undefined;
          this.lastPointerDown = undefined;
          this.draggedClick = undefined;
        }
      },
      { signal: this.events.signal },
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        const down = this.activePointer;
        if (down && down.pointerId === e.pointerId && e.buttons > 0 &&
            Math.hypot(e.clientX - down.x, e.clientY - down.y) > (down.type === "touch" ? 24 : 10))
          down.moved = true;
        const p = this.point(e);
        const pick = p ? pickTile(p.x, p.y) : null;
        const animal = e.pointerType === "mouse" && !pick && p ? this.animalAt(p) : undefined;
        if (animal !== this.hoveredAnimal) {
          const previous = this.hoveredAnimal;
          this.clearAnimalHover();
          if (previous) onAnimalHover(null);
          this.hoveredAnimal = animal;
          if (animal && p) this.animalHoverTimer = window.setTimeout(() => {
            if (this.animalAt(p) === animal) onAnimalHover(animal, p);
          }, 500);
        }
        this.hover = pick
          ? (this.farm?.tiles.find(
              (t) => t.column === pick.column && t.row === pick.row,
            ) ?? null)
          : null;
        this.onHover(
          canInspect() ? this.hover : null,
          canInspect() && pick ? tileCenter(pick.column, pick.row) : null,
          e.pointerType,
        );
      },
      { signal: this.events.signal },
    );
    canvas.addEventListener(
      "pointerleave",
      (e) => {
        if ((e?.relatedTarget as HTMLElement | null)?.closest?.("#plant-health")) return;
        if (this.hoveredAnimal) onAnimalHover(null);
        this.clearAnimalHover();
        this.hover = null;
        this.onHover(null, null);
      },
      { signal: this.events.signal },
    );
    canvas.addEventListener(
      "click",
      (e) => {
        const dragged = this.draggedClick;
        this.draggedClick = undefined;
        if (dragged && performance.now() <= dragged.expires && Math.hypot(e.clientX - dragged.x, e.clientY - dragged.y) <= 24) {
          this.activePointer = undefined;
          this.lastPointerDown = undefined;
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        const pointerType = this.clickPointerType(e);
        if (!this.farm) return;
        const p = this.point(e);
        if (!p) {
          this.onEmptyTap();
          return;
        }
        const pick = pickTile(p.x, p.y);
        if (pick) {
          const tile = this.farm.tiles.find(
            (t) => t.column === pick.column && t.row === pick.row,
          );
          if (tile) this.onTile(tile, pointerType);
          else this.onEmptyTap();
          return;
        }
        this.onEmptyTap();
        const animal = this.animalAt(p, pointerType);
        if (animal) {
          onAnimal(animal, pointerType);
        }
      },
      { signal: this.events.signal },
    );
    // Cap redraws at 30 fps; requestAnimationFrame pauses naturally in hidden tabs.
    this.animation = window.requestAnimationFrame(this.animate);
  }
  private clickPointerType(event: MouseEvent): string {
    const down = this.lastPointerDown;
    this.activePointer = undefined;
    this.lastPointerDown = undefined; // A touch must not leak into a later mouse/keyboard click.
    const reported = "pointerType" in event && typeof event.pointerType === "string" && event.pointerType
      ? event.pointerType : "mouse";
    const age = down ? performance.now() - down.time : Infinity;
    // iOS may report a synthetic click as mouse (even detail === 0). Prefer the real
    // pointerdown only for the same recent tap, not an unrelated or stale click.
    if (down && down.type !== "mouse" && age >= 0 && age <= 1500 &&
        Math.hypot(event.clientX - down.x, event.clientY - down.y) <= 24)
      return down.type;
    return reported;
  }

  private clearAnimalHover() {
    if (this.animalHoverTimer !== undefined) window.clearTimeout(this.animalHoverTimer);
    this.animalHoverTimer = undefined;
    this.hoveredAnimal = undefined;
  }
  private animalAt(point: { x: number; y: number }, pointerType = "mouse") {
    const seconds = performance.now() / 1000;
    const sleep = periodAt(new Date()) === "night";
    const contains = (rect: ReturnType<typeof spriteDrawRect>) =>
      point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
    const growthTargets: {id: string; rect: ReturnType<typeof spriteDrawRect>}[] = [];
    const hit = this.farm?.animals.find(({ id, stage }) => {
      if (id === "pavao") return this.lastPeacock && contains(this.lastPeacock.bounds);
      if (id === "porco" || id === "burro") {
        const pose = this.growthPose(id, stage, seconds, sleep);
        if (!pose) return false;
        const {sprite, x, bottom, width, flip} = pose;
        const rect = spriteDrawRect(x, bottom, width, sprite.x, sprite.y, sprite.w, sprite.h,
          sprite.footBottom, flip ? 1 - sprite.footCenterX : sprite.footCenterX);
        growthTargets.push({id, rect});
        return contains(rect);
      }
      const [x, y, width] = animalLayout[id] ?? [0, 0, 0];
      const motion = animalMotion(id, seconds, sleep);
      const bottom = 900 - y + motion.dy;
      return Math.abs(point.x - x - motion.dx) < width / 2 && point.y < bottom && point.y > bottom - width;
    })?.id;
    if (hit) return hit;
    if (pointerType === "touch" && growthTargets.length > 0) {
      const viewport = this.canvas.getBoundingClientRect();
      const scale = sceneTransform(viewport.width, viewport.height).scaleX;
      if (scale > 0) {
        for (const {id, rect} of growthTargets) {
          const padX = Math.min(48, Math.max(0, (44 / scale - rect.width) / 2));
          const padY = Math.min(48, Math.max(0, (44 / scale - rect.height) / 2));
          if (contains({x: rect.x - padX, y: rect.y - padY,
            width: rect.width + 2 * padX, height: rect.height + 2 * padY})) return id;
        }
      }
    }
    if (!this.lastPeacock || !this.farm?.animals.some(({id}) => id === "pavao")) return;
    const rect = this.lastPeacock.bounds, viewport = this.canvas.getBoundingClientRect();
    const scale = sceneTransform(viewport.width, viewport.height).scaleX;
    // Padding is only a fallback: plots and neighboring animals keep their own targets.
    const minimum = pointerType === "touch" && scale > 0 ? Math.max(48, 44 / scale) : 48;
    const width = Math.max(rect.width, minimum), height = Math.max(rect.height, minimum);
    if (contains({x: rect.x - (width - rect.width) / 2, y: rect.y - (height - rect.height) / 2, width, height})) return "pavao";
  }
  close() {
    this.clearAnimalHover();
    window.cancelAnimationFrame(this.animation);
    this.events.abort();
  }
  update(farm: Farm) {
    if (this.farm?.owner === farm.owner) {
      const incoming = new Map(
        farm.tiles.map((tile) => [`${tile.column}:${tile.row}`, tile]),
      );
      for (const previous of this.farm.tiles) {
        const current = incoming.get(`${previous.column}:${previous.row}`);
        if (!current) continue;
        const kind = tileEffect(previous, current);
        if (kind)
          this.tileEffects.push({
            column: current.column,
            row: current.row,
            kind,
            started: performance.now(),
          });
      }
      this.tileEffects = this.tileEffects.slice(-24);
    }
    this.farm = farm;
    this.prunePaidBuildingSprites();
    this.draw();
  }
  /**
   * Paid house WebPs are large (~6 MiB decoded each). Keep only the active pair
   * plus classic fallbacks so switching collections cannot retain all six packs.
   * In-flight loads (null) stay until onload; onload discards abandoned keys.
   * Fence/background sprites are left alone.
   */
  private paidBuildingKeepKeys() {
    const keep = new Set<string>();
    for (const path of [
      mainHousePath(this.farm?.activeMainHouseId),
      mainHousePath(DEFAULT_DECORATION),
      dogHousePath(this.farm?.activeDogHouseId),
      dogHousePath(DEFAULT_DECORATION),
    ]) {
      keep.add(`${path}:false:`);
      keep.add(`${path}:true:`);
    }
    return keep;
  }
  private prunePaidBuildingSprites() {
    const keep = this.paidBuildingKeepKeys();
    for (const key of [...this.sprites.keys()]) {
      if (!/\/decorations\/[^/]+\/(main-house|dog-house)\./.test(key)) continue;
      if (keep.has(key)) continue;
      if (this.sprites.get(key) === null) continue;
      this.sprites.delete(key);
    }
  }
  private point(e: PointerEvent | MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return screenToWorld(
      { x: e.clientX - rect.left, y: e.clientY - rect.top },
      sceneTransform(rect.width, rect.height),
    );
  }
  private sprite(
    path: string,
    trim = false,
    half?: number,
  ): Sprite | undefined {
    const key = `${path}:${trim}:${half ?? ""}`;
    const cached = this.sprites.get(key);
    if (cached) return cached;
    if (cached === null) return;
    this.sprites.set(key, null);
    const image = new Image();
    image.src = "/assets/" + path;
    image.onload = () => {
      // Drop late completions for paid houses that are no longer active.
      if (
        /\/decorations\/[^/]+\/(main-house|dog-house)\./.test(key) &&
        !this.paidBuildingKeepKeys().has(key)
      ) {
        this.sprites.delete(key);
        return;
      }
      let source: HTMLImageElement | HTMLCanvasElement = image;
      if (half !== undefined) {
        const part = document.createElement("canvas"),
          partWidth = Math.floor(image.width / 2);
        part.width = partWidth;
        part.height = image.height;
        part
          .getContext("2d")!
          .drawImage(
            image,
            half * partWidth,
            0,
            partWidth,
            image.height,
            0,
            0,
            partWidth,
            image.height,
          );
        source = part;
      }
      let x = 0,
        y = 0,
        w = source.width,
        h = source.height,
        footBottom = 0,
        footCenterX = 0.5,
        footWidth = 1;
      if (trim) {
        const scratch = document.createElement("canvas");
        scratch.width = w;
        scratch.height = h;
        const context = scratch.getContext("2d", { willReadFrequently: true })!;
        context.drawImage(source, 0, 0);
        const pixels = context.getImageData(0, 0, w, h).data;
        const foot = measureSpriteFootprint(
          source.width,
          source.height,
          (col, row) => pixels[(row * source.width + col) * 4 + 3],
        );
        x = foot.left;
        y = foot.top;
        w = foot.width;
        h = foot.height;
        footBottom = foot.footBottom;
        footCenterX = foot.footCenterX;
        footWidth = foot.footWidth;
      }
      this.sprites.set(key, {
        image: source,
        x,
        y,
        w,
        h,
        footBottom,
        footCenterX,
        footWidth,
      });
      this.draw();
    };
    image.onerror = () => {
      this.failedSprites.add(key);
      console.warn("Asset indisponível:", path);
      this.draw();
    };
    return;
  }
  private drawSprite(
    s: Sprite,
    x: number,
    bottom: number,
    width: number,
    flip = false,
    glow?: { color: string; blur: number },
  ) {
    const rect = spriteDrawRect(
        x,
        bottom,
        width,
        s.x,
        s.y,
        s.w,
        s.h,
        s.footBottom,
        s.footCenterX,
      ),
      ctx = this.ctx;
    if (flip || glow) ctx.save();
    if (flip) {
      ctx.translate(x * 2, 0);
      ctx.scale(-1, 1);
    }
    if (glow) {
      // Canvas shadows follow the sprite's alpha, so the halo hugs the silhouette.
      // shadowBlur ignores the transform, so it scales with the backing store.
      ctx.shadowColor = glow.color;
      ctx.shadowBlur = glow.blur * (this.canvas.width / 1600);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }
    // A second pass with the halo makes it read on bright grass; the sprite stays the same.
    for (let pass = glow ? 2 : 1; pass > 0; pass--)
      ctx.drawImage(
        s.image,
        s.x,
        s.y,
        s.w,
        s.h,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
      );
    if (flip || glow) ctx.restore();
  }
  private thing(
    path: string,
    x: number,
    bottom: number,
    width: number,
    trim = false,
  ) {
    const s = this.sprite(path, trim);
    if (s) this.drawSprite(s, x, bottom, width);
  }
  private shadow(sprite: Sprite, x: number, bottom: number, width: number) {
    const ctx = this.ctx,
      shadow = animalShadowRect(x, bottom, width, sprite.footWidth);
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,.26)";
    ctx.beginPath();
    ctx.ellipse(
      shadow.x + shadow.rx,
      shadow.y,
      shadow.rx,
      shadow.ry,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();
  }
  private animal(
    path: string,
    x: number,
    bottom: number,
    width: number,
    flip: boolean,
    glow?: { color: string; blur: number },
  ) {
    const sprite = this.sprite(path, true);
    if (!sprite) return;
    this.shadow(sprite, x, bottom, width);
    this.drawSprite(sprite, x, bottom, width, flip, glow);
  }
  private growthPose(id: string, stage: string, seconds: number, sleep: boolean) {
    const [x, y] = animalLayout[id];
    const motion = animalMotion(id, seconds, sleep);
    const walking = animalWalkingFrame(id, motion.walking, seconds);
    const standing = this.sprite(animalPath(id, stage, false, false, false), true);
    const animated = this.sprite(animalPath(id, stage, sleep, walking, false), true);
    const sprite = animated ?? standing;
    if (!sprite) return;
    const width = animalRenderWidth(id, stage);
    // Walking crops vary in aspect ratio. Sleeping poses are naturally shorter.
    return {
      sprite, x: x + motion.dx, bottom: 900 - y + motion.dy,
      width: walking && standing
        ? widthForMatchingHeight(width, sprite.w, sprite.h, standing.w, standing.h)
        : width,
      flip: animalFlip(id, motion.facingRight),
    };
  }
  private drawAnimal(
    animal: Farm["animals"][number],
    seconds: number,
    sleep: boolean,
  ) {
    const layout = animalLayout[animal.id];
    if (!layout) return;
    if (animal.id === "porco" || animal.id === "burro") {
      const pose = this.growthPose(animal.id, animal.stage, seconds, sleep);
      if (pose) {
        const {sprite, x, bottom, width, flip} = pose;
        this.shadow(sprite, x, bottom, width);
        this.drawSprite(sprite, x, bottom, width, flip, hungerGlow(animal.status, seconds, reducedMotion()));
      }
      return;
    }
    const [x, y, width] = layout,
      motion = animalMotion(animal.id, seconds, sleep),
      walkingFrame = animalWalkingFrame(animal.id, motion.walking, seconds),
      xAt = x + motion.dx,
      bottom = 900 - y + motion.dy,
      glow = hungerGlow(animal.status, seconds, reducedMotion());
    if (animal.id === "abelha") {
      const path = "classic/animals/abelha/colmeia-abelha-atlas.png",
        hive = this.sprite(path, true, 0),
        bees = this.sprite(path, true, 1);
      if (hive) {
        this.shadow(hive, x, bottom, width);
        this.drawSprite(hive, x, bottom, width, false, glow);
      }
      if (!sleep && bees && hive)
        for (let i = 0; i < 4; i++) {
          const offset = beeOffset(i, seconds),
            beeX = x + offset.x + 16 * (bees.footCenterX - 0.5),
            beeBottom = bottom - (width * hive.h) / hive.w + 8 - offset.y;
          this.drawSprite(bees, beeX, beeBottom, 16);
        }
      return;
    }
    if (animal.id === "pavao") {
      // Warm every pose; retain the last decoded pose through a delayed load.
      const closed = this.sprite(animalPath("pavao", animal.stage, false, false, false), true),
        open = this.sprite(animalPath("pavao", animal.stage, false, false, true), true),
        sleeping = this.sprite(animalPath("pavao", animal.stage, true, false, false), true);
      const selected = sleep ? sleeping : motion.open ? open : closed;
      const sprite = selected ?? (this.lastPeacock ? undefined : closed ?? open ?? sleeping);
      if (sprite) {
        const geometry = peacockGeometry(sprite === open, sprite === sleeping);
        const normalized = {...sprite,
          footCenterX: (geometry.footX - sprite.x) / sprite.w,
          footBottom: (sprite.y + sprite.h - geometry.footY) / sprite.h,
          footWidth: sprite === sleeping ? 0.95 : 24 / (sprite.w * geometry.scale),
        };
        const width = sprite.w * geometry.scale;
        this.lastPeacock = {sprite: normalized, width,
          bounds: spriteDrawRect(x, bottom, width, sprite.x, sprite.y, sprite.w, sprite.h, normalized.footBottom, normalized.footCenterX)};
      }
      if (this.lastPeacock) {
        const {sprite, width} = this.lastPeacock;
        this.shadow(sprite, x, bottom, width);
        this.drawSprite(sprite, x, bottom, width, false, glow);
      }
      return;
    }
    const path = animalPath(
        animal.id,
        animal.stage,
        sleep,
        walkingFrame,
        motion.open,
      ),
      sprite = this.sprite(path, true);
    const needsWalkingReference =
        animal.id === "cachorro-robo" && !sleep && !walkingFrame,
      walkingPath = needsWalkingReference
        ? animalPath(animal.id, animal.stage, false, true, false)
        : undefined,
      walkingSprite = walkingPath ? this.sprite(walkingPath, true) : undefined;
    if (
      needsWalkingReference &&
      !walkingSprite &&
      !this.failedSprites.has(`${walkingPath}:true:`)
    ) return;
    const drawWidth =
      sprite && walkingSprite
        ? widthForMatchingHeight(
            width,
            sprite.w,
            sprite.h,
            walkingSprite.w,
            walkingSprite.h,
          )
        : width;
    this.animal(
      path,
      xAt,
      bottom,
      drawWidth,
      animalFlip(animal.id, motion.facingRight),
      glow,
    );
    const type = this.catalog.animals.find((item) => item.id === animal.id);
    if (showAnimalProduct(animal.status, type?.kind ?? "", animal.id))
      this.product(animalProductPath(animal.id)!, x + 38, bottom + 12, 28);
  }
  private product(path: string, x: number, bottom: number, width: number) {
    const sprite = this.sprite(path, true);
    if (!sprite) return;
    this.drawSprite(sprite, x, bottom, width);
  }
  private crop(
    path: string,
    x: number,
    bottom: number,
    height: number,
    dry: boolean,
  ) {
    const sprite = this.sprite(path);
    if (!sprite) return;
    const width = (height * sprite.image.width) / sprite.image.height,
      ctx = this.ctx;
    ctx.save();
    if (dry) ctx.filter = "sepia(.6) saturate(.8)";
    ctx.drawImage(sprite.image, x - width / 2, bottom - height, width, height);
    ctx.restore();
  }
  private matureGlow(x: number, y: number, seconds: number, offset: number) {
    const pulse = 0.55 + 0.45 * Math.sin(seconds * 3.85 + offset),
      ctx = this.ctx,
      gradient = ctx.createRadialGradient(x, y, 5, x, y, 74);
    gradient.addColorStop(0, `rgba(255,236,150,${0.45 * pulse})`);
    gradient.addColorStop(1, "rgba(255,236,150,0)");
    ctx.save();
    ctx.fillStyle = gradient;
    ctx.fillRect(x - 74, y - 54, 148, 108);
    ctx.restore();
  }
  private drawTileEffects() {
    const now = performance.now(),
      duration = 850,
      colors: Record<TileEffect, string> = {
        plow: "#bd8952",
        plant: "#88d354",
        water: "#68c8ff",
        harvest: "#ffe36e",
        "spread-weed": "#7fbc4a",
        "spread-pest": "#d8945d",
        weed: "#a7d455",
        pest: "#df7a75",
        fertilize: "#d3a8f1",
      };
    this.tileEffects = this.tileEffects.filter(
      (effect) => now - effect.started < duration,
    );
    for (const effect of this.tileEffects) {
      const progress = (now - effect.started) / duration,
        p = tileCenter(effect.column, effect.row),
        ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.fillStyle = colors[effect.kind];
      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2 + progress * 2,
          x = p.x + Math.cos(angle) * (12 + progress * 22),
          y = p.y - 18 - progress * 48 + Math.sin(angle) * (5 + progress * 7);
        ctx.beginPath();
        ctx.ellipse(
          x,
          y,
          effect.kind === "water" ? 3 : 4,
          effect.kind === "water" ? 6 : 4,
          angle,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
    }
  }
  /** The new pests grow/pop in only when a successful farm update first adds them. */
  private pestEntrance(column: number, row: number, kind: "spread-weed" | "spread-pest", reduced: boolean): number {
    if (reduced) return 1;
    const applied = this.tileEffects.find(effect =>
      effect.column === column && effect.row === row && effect.kind === kind);
    if (!applied) return 1;
    const progress = Math.max(0, Math.min(1, (performance.now() - applied.started) / 300));
    return 0.28 + 0.72 * (1 - (1 - progress) ** 3);
  }
  private fence(points: number[][], postPath: string, railPath: string) {
    const ctx = this.ctx;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      for (const height of [26, 49]) {
        ctx.save();
        ctx.translate(a[0], 900 - a[1] - height);
        ctx.rotate(Math.atan2(a[1] - b[1], b[0] - a[0]));
        const s = this.sprite(railPath);
        if (s)
          ctx.drawImage(
            s.image,
            0,
            -5,
            Math.hypot(b[0] - a[0], b[1] - a[1]),
            10,
          );
        ctx.restore();
      }
    }
    for (const [x, y] of points) this.thing(postPath, x, 903 - y, 25);
  }
  /** Prefer selected art when ready; keep classic on screen while it loads or if it fails. */
  private decorationThing(preferred: string, fallback: string, x: number, bottom: number, width: number) {
    const sprite = this.sprite(preferred) ?? this.sprite(fallback);
    if (sprite) this.drawSprite(sprite, x, bottom, width);
  }
  /** Fence post+rail swap together so styles never mix mid-load. */
  private resolvedFencePaths(id?: string | null): { post: string; rail: string } {
    const selected = fencePaths(id);
    const classic = fencePaths(DEFAULT_DECORATION);
    const post = this.sprite(selected.post);
    const rail = this.sprite(selected.rail);
    if (post && rail) return selected;
    this.sprite(classic.post);
    this.sprite(classic.rail);
    return classic;
  }
  private draw() {
    if (document.hidden) return;
    const ctx = this.ctx, now=new Date(),
      period = periodAt(now), mediaKey = period + ':' + christmasActive(now);
    if (this.mediaKey !== mediaKey) {
      this.mediaKey = mediaKey;
      this.onPeriodChange(period);
    }
    // Mobile camera may enlarge the backing store; drawing stays in 1600 × 900 world units.
    const resolution = this.canvas.width / 1600;
    if (resolution !== 1) ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
    ctx.clearRect(0, 0, 1600, 900);
    // A quiet placeholder also covers first entry, before any background is available.
    ctx.fillStyle = period === "night" ? "#27343c" : "#e7e3d8";
    ctx.fillRect(0, 0, 1600, 900);
    // Keep the last rendered art when both the new period and its classic fallback are loading.
    const background =
      this.sprite(backgroundArtPath(period, this.farm?.activeBackgroundId)) ??
      this.sprite(backgroundArtPath(period)) ?? this.lastBackground;
    if (background) this.lastBackground = background;
    // The 1478 × 1064 art is stretched to the 1600 × 900 world so the whole picture shows, as in the file.
    if (background) ctx.drawImage(background.image, 0, 0, 1600, 900);
    const houseId = this.farm?.activeMainHouseId;
    const dogHouseId = this.farm?.activeDogHouseId;
    const fence = this.resolvedFencePaths(this.farm?.activeFenceId);
    this.decorationThing(
      dogHousePath(dogHouseId),
      dogHousePath(DEFAULT_DECORATION),
      410,
      900 - 556,
      214,
    );
    this.decorationThing(
      mainHousePath(houseId),
      mainHousePath(DEFAULT_DECORATION),
      735,
      900 - 540,
      420,
    );
    this.fence(
      [
        [1108, 494],
        [1180, 509],
        [1262, 521],
        [1350, 528],
        [1440, 530],
        [1530, 525],
        [1620, 517],
      ],
      fence.post,
      fence.rail,
    );
    if (!this.farm) return;
    const seconds = performance.now() / 1000,
      sleep = period === "night";
    for (const animal of this.farm.animals)
      if (animalInsidePen(animal.id)) this.drawAnimal(animal, seconds, sleep);
    this.fence(
      [
        [986, 410],
        [1072, 370],
        [1160, 334],
        [1250, 304],
        [1342, 280],
        [1434, 262],
        [1526, 250],
        [1618, 244],
      ],
      fence.post,
      fence.rail,
    );
    for (const animal of this.farm.animals)
      if (animalLayer(animal.id) === "back" && !animalInsidePen(animal.id))
        this.drawAnimal(animal, seconds, sleep);
    const tiles = [...this.farm.tiles].sort(
      (a, b) => a.row - b.row || a.column - b.column,
    );
    for (const tile of tiles) {
      const p = tileCenter(tile.column, tile.row);
      const terrain =
        !tile.unlocked || tile.state === "GRASS"
          ? "grama-default"
          : tile.state === "DEAD" || (tile.dry && tile.state !== "READY")
            ? "terra-seca"
            : tile.state === "PLOWED"
              ? "terra-arada"
              : "terra-molhada";
      const s = this.sprite(`classic/terrain/${terrain}.png`);
      const art = tileArtRect(tile.column, tile.row, terrain);
      if (s) {
        ctx.save();
        if (!tile.unlocked) ctx.globalAlpha = 0.72;
        ctx.drawImage(s.image, art.x, art.y, art.width, art.height);
        ctx.restore();
      }
      if (this.hover === tile) {
        const highlight = this.sprite("classic/terrain/terra-destaque.png"),
          rect = tileArtRect(tile.column, tile.row, "terra-destaque");
        if (highlight) {
          ctx.save();
          ctx.globalAlpha = 0.48;
          ctx.drawImage(
            highlight.image,
            rect.x,
            rect.y,
            rect.width,
            rect.height,
          );
          ctx.restore();
        }
      }
    }
    for (const tile of tiles) {
      if (!tile.unlocked) continue;
      const p = tileCenter(tile.column, tile.row);
      const crop = this.catalog.crops.find((c) => c.id === tile.cropId),
        ready = tile.state === "READY";
      if (ready)
        this.matureGlow(p.x, p.y - 10, seconds, tile.column + tile.row);
      if (tile.weeds) {
        // The weeds remain rooted beside the crop; only their leaves sway.
        const reduced = reducedMotion();
        const motion = pestSpriteMotion("weed", seconds, tile.row * 6 + tile.column, 0, reduced);
        const entrance = this.pestEntrance(tile.column, tile.row, "spread-weed", reduced);
        ctx.save();
        ctx.translate(p.x - 35, p.y - 3);
        ctx.rotate(motion.angle);
        ctx.scale(entrance, entrance);
        this.thing("classic/effects/erva-nova.png", 0, 0, 27, true);
        ctx.restore();
      }
      if (tile.state === "DEAD") {
        const plant = this.sprite("classic/terrain/planta-morta.png", true);
        if (plant) {
          const height = (86 * plant.h) / plant.w;
          ctx.drawImage(
            plant.image,
            plant.x,
            plant.y,
            plant.w,
            plant.h,
            p.x - 43,
            p.y + 10 - height,
            86,
            height,
          );
        }
      } else if (crop)
        this.crop(
          `classic/crops/plants_phase_one_to_five/${crop.spriteStem}_${tile.stage}.png`,
          p.x,
          p.y + 10,
          cropHeight(tile.stage),
          tile.dry && !ready,
        );
      if (tile.insects > 0) {
        const reduced = reducedMotion();
        const count = Math.min(3, tile.insects);
        const worm = this.sprite("classic/effects/minhoca-nova.png", true);
        const entrance = this.pestEntrance(tile.column, tile.row, "spread-pest", reduced);
        // Separate tiny crawlers instead of a static, stretched bitmap of 2-3 worms.
        for (let index = 0; index < count; index++) {
          const motion = pestSpriteMotion("worm", seconds, tile.row * 6 + tile.column, index, reduced);
          ctx.save();
          ctx.translate(p.x + (index - (count - 1) / 2) * 29 + motion.dx, p.y + 14 + (index % 2) * 5 + motion.dy);
          ctx.rotate(motion.angle);
          ctx.scale(entrance, entrance);
          // Center the visible crawler; its lowest pixels are near the right tip.
          if (worm) this.drawSprite(worm, 23 * (worm.footCenterX - 0.5), 0, 23);
          ctx.restore();
        }
      }
      if (this.farm.own && tile.protected) {
        this.thing("classic/icons/icone-cadeado.png",p.x+58,p.y+6,18,true);
      }
    }
    for (const animal of this.farm.animals)
      if (animalLayer(animal.id) === "front")
        this.drawAnimal(animal, seconds, sleep);
    this.drawTileEffects();
    if (this.farm.own && this.farm.nextPlot) {
      const p = tileCenter(this.farm.nextPlot.column, this.farm.nextPlot.row);
      this.thing("classic/terrain/placa-terreno.png", p.x, p.y, 65, true);
    }
  }
}
