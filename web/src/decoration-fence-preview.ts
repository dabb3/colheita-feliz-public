/** Menu-only fence preview: 3 posts + 2 dual-rail spans. Farm geometry stays in Scene. */

export interface FencePreviewHandlers {
  onReady?: (root: HTMLElement) => void;
  onError?: () => void;
}

export interface FencePreview {
  root: HTMLElement;
  /** Reload both parts after a failure or explicit retry. */
  retry: () => void;
  /** Drop listeners and bump generation so late loads cannot paint or notify. */
  dispose: () => void;
}

export function createFencePreview(
  doc: Pick<Document, "createElement">,
  postPath: string,
  railPath: string,
  alt: string,
  handlers: FencePreviewHandlers = {},
): FencePreview {
  const wrap = doc.createElement("div");
  wrap.className = "decoration-fence-preview decoration-preview";
  wrap.setAttribute("role", "img");
  wrap.setAttribute("aria-label", alt);
  const canvas = doc.createElement("canvas") as HTMLCanvasElement;
  canvas.className = "decoration-fence-canvas";
  canvas.width = 720;
  canvas.height = 300;
  wrap.append(canvas);

  const post = doc.createElement("img") as HTMLImageElement;
  const rail = doc.createElement("img") as HTMLImageElement;
  let generation = 0;
  let failed = false;
  let disposed = false;

  const paint = () => {
    if (disposed || failed) return;
    if (!post.complete || !rail.complete || post.naturalWidth <= 0 || rail.naturalWidth <= 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const gen = generation;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const pad = 20,
      postW = 48,
      postH = postW * (post.naturalHeight / post.naturalWidth);
    const usableH = canvas.height - pad * 2,
      scale = Math.min(1, usableH / postH),
      drawW = postW * scale,
      drawH = postH * scale;
    const lift = 22 * scale,
      railGap = [36 * scale, 62 * scale],
      railThick = 14 * scale;
    const spanX = canvas.width - pad * 2 - drawW,
      baseY = pad;
    const placed: [[number, number], [number, number], [number, number]] = [
      [pad + drawW / 2, baseY],
      [pad + drawW / 2 + spanX / 2, baseY + lift],
      [pad + drawW / 2 + spanX, baseY + lift * 2],
    ];
    for (let i = 1; i < placed.length; i++) {
      const a = placed[i - 1],
        b = placed[i];
      for (const height of railGap) {
        ctx.save();
        ctx.translate(a[0], canvas.height - a[1] - height);
        ctx.rotate(Math.atan2(a[1] - b[1], b[0] - a[0]));
        ctx.drawImage(rail, 0, -railThick / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), railThick);
        ctx.restore();
      }
    }
    for (const [x, y] of placed) ctx.drawImage(post, x - drawW / 2, canvas.height - y - drawH, drawW, drawH);
    if (disposed || gen !== generation || failed) return;
    wrap.dataset.painted = "1";
    handlers.onReady?.(wrap);
  };

  const fail = () => {
    if (disposed || failed) return;
    failed = true;
    delete wrap.dataset.painted;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    handlers.onError?.();
  };

  const onPostLoad = () => paint();
  const onRailLoad = () => paint();
  const onPostError = () => fail();
  const onRailError = () => fail();
  post.addEventListener("load", onPostLoad);
  rail.addEventListener("load", onRailLoad);
  post.addEventListener("error", onPostError);
  rail.addEventListener("error", onRailError);

  const load = () => {
    if (disposed) return;
    generation++;
    failed = false;
    delete wrap.dataset.painted;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    post.src = `/assets/${postPath}`;
    rail.src = `/assets/${railPath}`;
    if (post.complete && rail.complete) paint();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    generation++;
    post.removeEventListener("load", onPostLoad);
    rail.removeEventListener("load", onRailLoad);
    post.removeEventListener("error", onPostError);
    rail.removeEventListener("error", onRailError);
    post.src = "";
    rail.src = "";
    delete wrap.dataset.painted;
  };

  load();
  return { root: wrap, retry: load, dispose };
}
