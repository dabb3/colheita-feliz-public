# Task 6 — WebP lossless definitivo (casas/casinhas)

**Estado:** aplicado localmente; aguarda revisão final. Sem push/PR/merge/deploy.

## Decisão

- 12 assets (`main-house` + `dog-house` × 6 coleções) → **WebP lossless 1536×1024** via `cwebp -lossless -exact`.
- Mourão/trilho permanecem PNG.
- PNGs mestres em `assets/designer-originals/decorations/` (fora do bundle).
- Catálogo visual aponta para `.webp`; servidor/IDs/preços/geometria intactos.
- Casinha oriental: sem alteração artística.

## Equivalência RGBA

12/12 arquivos: **EXACT** pixel a pixel (PNG mestre ↔ WebP). Manifesto: `.tools/decoration-task6-apply/manifest.json`.

## Tamanhos (12 casas)

| | Bytes |
|---|---:|
| PNG antes | 17 996 105 |
| WebP depois | 12 864 548 |
| Economia | **28,5%** |

Por coleção: ver `manifest.json` (`savedPct` por asset).

## Bundle

- `web/public/.../main-house.webp` + `dog-house.webp`
- Sem PNG de casa paga no `dist` (build limpa `dist` antes de copiar)
- Cercas: `fence-post.png` / `fence-rail.png`

## Cache

| Camada | Estratégia |
|---|---|
| Prévia do menu (`DecorationImageCache`) | LRU **8** entradas; preload só vizinhos |
| Sprites da fazenda (`Scene`) | Prune de casas/casinhas pagas inativas após `update`; mantém ativo + clássico; cerca/fundo intactos |

Fallback clássico e carga sob demanda preservados.

## Evidências

`.tools/decoration-task6-apply/shots/` — Chromium/WebKit mobile, zoom máx., câmera nas casas; `after-six-switches.png` por engine.

ZIP: `Downloads/decoration-task6-apply-captures.zip`.

## Testes

| Check | Resultado |
|---|---|
| RGBA 12/12 | exact |
| `npm test` | 453 pass |
| `tsc` / `build:local` | ok |
| `:server:test` / `:core:test` | ok |
| integration Decorations* | ok |
| farm Playwright | 12 pass / 6 skip |
| layout Chromium+WebKit | ver log |
| 12 refs `farm.spec.ts-snapshots` | intactas |
| Safari iOS Simulator | pendente (Windows) |

## Confirmações

DESKTOP: SEM NOVAS IMPLEMENTAÇÕES · PUSH/PR/MERGE/DEPLOY: NÃO
