import test from 'node:test';
import assert from 'node:assert/strict';
import {createFencePreview} from '../src/decoration-fence-preview.ts';

type FakeImg = HTMLImageElement & {
  _src: string;
  listeners: Map<string, Set<() => void>>;
  complete: boolean;
  naturalWidth: number;
  naturalHeight: number;
};

function fakeDoc() {
  const draws: {kind: 'post' | 'rail'; args: unknown[]}[] = [];
  const images: FakeImg[] = [];
  const createElement = (tag: string) => {
    if (tag === 'canvas') {
      const canvas = {
        className: '',
        width: 0,
        height: 0,
        getContext() {
          return {
            clearRect() {},
            save() {},
            restore() {},
            translate() {},
            rotate() {},
            drawImage(image: FakeImg, ...rest: unknown[]) {
              draws.push({kind: images.indexOf(image) === 0 ? 'post' : 'rail', args: [image, ...rest]});
            },
          };
        },
      };
      return canvas as unknown as HTMLCanvasElement;
    }
    if (tag === 'img') {
      const listeners = new Map<string, Set<() => void>>();
      const img = {
        _src: '',
        complete: false,
        naturalWidth: 0,
        naturalHeight: 0,
        listeners,
        addEventListener(type: string, handler: () => void) {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type)!.add(handler);
        },
        removeEventListener(type: string, handler: () => void) {
          listeners.get(type)?.delete(handler);
        },
        set src(value: string) {
          this._src = value;
          this.complete = false;
          this.naturalWidth = 0;
          this.naturalHeight = 0;
        },
        get src() {
          return this._src;
        },
        finish(ok = true) {
          if (ok) {
            this.complete = true;
            this.naturalWidth = tag === 'img' ? 64 : 64;
            this.naturalHeight = this._src.includes('rail') || this._src.includes('trilho') ? 34 : 240;
            for (const handler of listeners.get('load') ?? []) handler();
          } else {
            for (const handler of listeners.get('error') ?? []) handler();
          }
        },
      } as FakeImg;
      images.push(img);
      return img;
    }
    const el = {
      className: '',
      dataset: {} as Record<string, string>,
      children: [] as unknown[],
      setAttribute() {},
      append(...nodes: unknown[]) {
        this.children.push(...nodes);
      },
    };
    return el as unknown as HTMLElement;
  };
  return {doc: {createElement} as Pick<Document, 'createElement'>, draws, images};
}

test('fence preview draws post and rail only after both images load asynchronously', () => {
  const {doc, draws, images} = fakeDoc();
  let ready = 0;
  createFencePreview(doc, 'classic/fence/mourao.png', 'classic/fence/trilho.png', 'Cerca clássica', {
    onReady: () => {
      ready++;
    },
  });
  assert.equal(images.length, 2);
  assert.equal(draws.length, 0);
  assert.equal(ready, 0);
  images[0].finish(true);
  assert.equal(draws.length, 0, 'single component must not paint');
  images[1].finish(true);
  assert.ok(draws.some(d => d.kind === 'post'), 'drawImage must run for the post');
  assert.ok(draws.some(d => d.kind === 'rail'), 'drawImage must run for the rail');
  assert.equal(ready, 1);
});

test('fence preview reports error, clears paint marker, and retries a cold load', () => {
  const {doc, draws, images} = fakeDoc();
  let errors = 0,
    ready = 0;
  const preview = createFencePreview(doc, 'a/post.png', 'a/rail.png', 'Cerca', {
    onReady: () => {
      ready++;
    },
    onError: () => {
      errors++;
    },
  });
  images[0].finish(false);
  assert.equal(errors, 1);
  assert.equal(ready, 0);
  assert.equal(preview.root.dataset.painted, undefined);
  assert.equal(draws.length, 0);
  const before = images.length;
  preview.retry();
  assert.equal(images.length, before, 'retry reuses the same img elements');
  images[0].finish(true);
  images[1].finish(true);
  assert.equal(ready, 1);
  assert.equal(preview.root.dataset.painted, '1');
  assert.ok(draws.length > 0);
});

test('dispose ignores late load completions after the item was replaced', () => {
  const {doc, draws, images} = fakeDoc();
  let ready = 0;
  const preview = createFencePreview(doc, 'a/post.png', 'a/rail.png', 'Cerca', {
    onReady: () => {
      ready++;
    },
  });
  preview.dispose();
  images[0].finish(true);
  images[1].finish(true);
  assert.equal(ready, 0);
  assert.equal(draws.length, 0);
});
