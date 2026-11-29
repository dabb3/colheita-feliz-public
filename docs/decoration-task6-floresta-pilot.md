# Task 6 — Piloto gráfico Floresta Encantada (casa + casinha)

**Estado:** evidências geradas; **aguardando aprovação** antes de aplicar a outras coleções ou ao catálogo.

## Escopo

- Só Floresta Encantada; só `main-house` e `dog-house`.
- Mourão/trilho originais intactos.
- Catálogos e PNGs de produção **não** alterados.
- Variantes só em `web/test-results/decoration-task6/` (scratch).

## Variantes

| ID | Formato | Resolução |
|---|---|---|
| original-png-1536 | PNG | 1536×1024 |
| webp-lossless-1536 | WebP lossless (`cwebp -exact`) | 1536×1024 |
| webp-lossless-1200 | WebP lossless | 1200×800 |
| webp-lossless-900 | WebP lossless | 900×600 |
| png-classic | PNG | 600×400 / 320×213 |

## Equivalência RGBA (medido)

`original-png-1536` vs `webp-lossless-1536` com `cwebp -lossless -exact`:

- **main-house:** EXACT (0 diffs)
- **dog-house:** EXACT (0 diffs)

Nota: sharp WebP lossless sem `-exact` alterava RGB sob alpha=0; opacos já eram idênticos. Encoder usado no piloto: libwebp `cwebp -exact`.

## Tabela comparativa (casa + casinha somadas)

Valores **medidos**. Memória = `width×height×4` após decode (CPU/browser bitmap); GPU real pode diferir.

| Variante | Arquivo (KiB) | Decode RGBA (MiB) | Browser decode méd. main/dog (ms) | Browser total fetch+decode méd. main/dog (ms) | Node sharp decode méd. soma (ms) |
|---|---:|---:|---:|---:|---:|
| original-png-1536 | 2868.2 | 12.000 | 18.3 / 14.3 | 50.0 / 40.7 | 54.03 |
| webp-lossless-1536 | 1995.7 | 12.000 | 24.3 / 21.3 | 47.0 / 40.7 | 6.44 |
| webp-lossless-1200 | 1379.2 | 7.324 | 16.0 / 16.0 | 27.7 / 35.3 | 5.38 |
| webp-lossless-900 | 815.1 | 4.120 | 16.3 / 8.7 | 25.3 / 15.7 | 3.91 |
| png-classic | 532.7 | 1.176 | 3.3 / 1.3 | 11.7 / 5.0 | 9.43 |

Fonte JSON: `web/test-results/decoration-task6/metrics/summary-table.json`.

### Orçamento Retina / zoom máximo (estimativa de necessidade)

- Casa desenhada a **420 CSS px** de largura.
- DPR 3 → ~**1260 px** de largura no framebuffer.
- 1536 ≥ 1260 (folga). 1200 ≈ 1260 (limítrofe). 900 e 600 exigem upscale.

## Evidências visuais

Perfis Playwright (câmera/viewport/DPR/zoom fixos por perfil):

- `shots/chromium-desktop-retina` (1280×800, DPR 2)
- `shots/chromium-mobile-maxzoom` (390×844, DPR 3, zoom máx.)
- `shots/webkit-mobile-maxzoom` (390×844, DPR 3, zoom máx.)

Cada perfil: full + detalhes casa/casinha × 5 variantes.

Side-by-side: `side-by-side/` (HTML + capturas DPR 2).

ZIP: `web/test-results/decoration-task6-captures.zip` e `Downloads/decoration-task6-captures.zip`.

## Recomendação técnica (prioridade: qualidade → memória → tempo → tamanho)

1. **Não adotar `png-classic` nem `webp-lossless-900`** se qualidade no zoom máximo Retina for prioridade: upscale visível frente a 1536.
2. **Melhor ganho sem perda de qualidade de pixel:** trocar PNG 1536 por **WebP lossless 1536 (`-exact`)**.
   - Pixels RGBA idênticos (medido).
   - Mesma memória decodificada (12 MiB para o par).
   - ~30% menos bytes em disco/rede (2868 → 1996 KiB no par).
   - Tempo total browser semelhante ao PNG; decode WebP um pouco mais lento, fetch menor.
3. **Se memória for o próximo gargalo aceitável:** considerar **WebP lossless 1200×800** como meio-termo (~39% menos RAM decodificada no par; qualidade limítrofe no DPR 3).
4. **Aplicação às demais coleções:** só após aprovação explícita deste piloto.

## Confirmações

- Originais em `web/public/assets/classic/decorations/floresta_encantada/` intactos.
- Catálogos não alterados.
- WEB ONLY; commits locais; sem push/PR/merge/deploy.
