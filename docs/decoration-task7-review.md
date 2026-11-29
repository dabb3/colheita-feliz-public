# Task 7 — Revisão consolidada Decoration System V1

**Estado:** Task 7.1 aplicada (prévia da cerca + limpeza no close). Aguarda aprovação final. Sem push/PR/merge/deploy.

## Revisor independente

Agente read-only no intervalo `fcf9188..85582c6` (antes das correções Task 7).

- Critical: nenhum
- Important tratados: prune de onload tardio; liberação do cache de prévia ao sair de Decorações; enquadramento das capturas; MIME WebP no serve/review local
- Important restante (não bloqueante): medição real de RAM em iOS; confirmação definitiva de preços pelo proprietário
- Docs canônicas `architecture.md`/`quality.md` estão sob `/docs/` ignorado no Git público; contrato registrado neste handoff e em `decoration-system-v1.md`

## Correções Task 7

| Item | Mudança |
|---|---|
| Scene prune | `onload` descarta sprite pago abandonado; teste de regressão |
| Cache de prévia | `DecorationImageCache.clear()` ao sair do diálogo Decorações |
| Capturas | crop do bitmap `#farm` centrado (`footCenterX=0.5`); casa e casinha integrais em zoom máx. |
| Serve local | MIME `image/webp` |

## Evidências

`.tools/decoration-task7-review/` — ZIP consolidado, relatório do revisor, manifesto, logs de teste, shots corrigidos.

## Testes (esta máquina)

| Check | Resultado |
|---|---|
| `npm test` (web) | 454 pass |
| `build:local` | ok |
| `:core:test` + `:server:test` | ok |
| `test:browser` (Chromium + WebKit mobile) | 15 pass / 9 skip |
| `test:e2e` layout (Chromium/WebKit desktop+mobile) | 23 pass / 12 skip |
| 12 refs `farm.spec.ts-snapshots` | hashes intactos |
| Bundle: 12 house WebP, 0 house PNG pago | ok |
| Safari iOS Simulator | pendente (Windows) |

## Confirmações

DESKTOP: SEM NOVAS IMPLEMENTAÇÕES · PUSH/PR/MERGE/DEPLOY: NÃO · WEB ONLY
