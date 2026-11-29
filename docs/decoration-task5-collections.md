# Task 5 — 6 coleções de decoração (web)

## Decisão Mundo dos Doces

Assets do ZIP do designer (`Variações.zip`) substituíram a pasta `mundo_dos_doces` já versionada.

- Hash anterior `main-house.png`: `4BF79773…`
- Hash ZIP: `B25DBE76…`
- Dimensões ZIP: casas 1536×1024; mourão 64×240; trilho 256×34
- IDs e ownership inalterados (`mundo_dos_doces`)

Motivo: ZIP é a entrega 1536×1024 alinhada à spec; a versão anterior era menor (~270 KB).

## IDs

| Coleção | Slug |
|---------|------|
| Floresta Encantada | `floresta_encantada` |
| Jardim Oriental | `jardim_oriental` |
| Mundo dos Doces | `mundo_dos_doces` |
| Planeta Alienígena | `planeta_alienigena` |
| Terra Vulcânica | `terra_vulcanica` |
| Tropical | `tropical` |

Preços locais: MAIN 750000 / DOG 250000 / FENCE 350000 GOLD.

## Safari iOS Simulator (não executar no Windows)

Precondições: macOS, Xcode, `build:local`, API `AUTH_MODE=development`, Postgres descartável.

```bash
xcrun simctl boot "iPhone 15"
npm run test:safari:simulator --prefix web
```

## Evidências

`web/test-results/decoration-task5/` — por coleção (`desktop`/`mobile`), `_menus`, `_mixed`, `_visit`.

ZIP: `web/test-results/decoration-task5-captures.zip` (22 PNGs).

## Achado artístico

- `jardim_oriental` casinha: orientação da entrada diverge do clássico (abertura à esquerda). Sem redesign nesta task.
