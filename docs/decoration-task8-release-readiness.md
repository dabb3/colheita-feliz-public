# Task 8 — Release readiness (Decorations System V1)

**Estado:** relatório local pronto. Sem push/PR/merge/deploy até autorização expressa do proprietário.

## Decisões definitivas (proprietário)

| Item | Valor |
|---|---|
| Coleções | 6 |
| Decorações pagas | 18 (6×3 categorias) |
| Assets | 24 (12 WebP casa/casinha + 12 PNG cerca) |
| Casa principal | **750.000 GOLD** |
| Casa do cachorro | **250.000 GOLD** |
| Cerca | **350.000 GOLD** |
| Casas/casinhas | WebP lossless exact 1536×1024 |
| Cercas | PNG |
| Casinha oriental | preservar arte atual; pendência artística **não bloqueante** |
| Escopo | WEB ONLY, funcionalmente congelado |

Catálogo autoritativo: `Decorations.java` — valores já coincidem; comentário atualizado na Task 8.

## Identidade dos commits (`fcf9188..HEAD`)

- Author/Committer em **todos** os 32 commits: `Lucas <92616676+dabb3@users.noreply.github.com>`
- Trailer `Co-authored-by: Cursor <cursoragent@cursor.com>`: presente em 25/32 (atribuição automática do Cursor)
- Sem trailer Cursor: 7 commits (Task 4 / 4.1)
- Histórico **não** reescrito; trailers preservados

## Divergência com a default remota

Após `git fetch` (somente leitura):

| Ref | SHA |
|---|---|
| Feature HEAD | ver relatório final / `git rev-parse HEAD` |
| `origin/codex/online-core-compartilhado` | `fcf91882e05c447cf7d0d1e2cf723414300ed4b2` |
| Merge-base | `fcf9188` (= base da feature) |

- Commits novos na default desde a base: **0**
- Feature à frente da default: **32** commits
- Estratégia recomendada: **fast-forward** (ou PR equivalente) quando autorizado; sem merge/rebase necessário agora
- Conflitos potenciais: **nenhum** com a default atual

## Consistência final

- 6 coleções / 18 itens pagos / 24 assets no `web/public`
- 12 WebP; manifesto Task 6: RGBA exact **12/12**
- 12 PNG mestres só em `assets/designer-originals/` (fora do bundle); 0 `*house.png` em public
- Contas antigas → clássico; `farm_backgrounds` intacta; visita sem ownership
- Cache LRU + clear no close; fallback clássico no Scene
- `CREATE TABLE IF NOT EXISTS farm_decorations` + upsert por `(owner,category)` idempotente
- Publicação: **servidor antes do cliente** (cliente novo + servidor antigo = só clássico)

## Safari iOS Simulator (macOS) — não executado neste host Windows

Reutilizar README / CI existentes:

```sh
npm ci --ignore-scripts --prefix web
npm run build:local --prefix web
npm run test:safari:coordinates --prefix web
node web/e2e/safari-simulator.mjs --list
# API :8080 + web :5173 + review :5174 + Appium :4723 + Postgres descartável
npm run test:safari:simulator --prefix web
```

Requisitos: macOS, Xcode 16.4, Appium 2.19 + XCUITest 9.10.5, JDK 21, Node 24, PostgreSQL 17 descartável.

**iPhone físico:** não validado; não declarar aprovado sem execução em dispositivo real.

## Plano de publicação e rollback

### Publicação
1. Autorização expressa do proprietário.
2. PR da feature → `codex/online-core-compartilhado` (fast-forward possível hoje); 1 aprovação humana.
3. Deploy **servidor** (DDL `farm_decorations` sobe sozinha; sem migração de saldos).
4. Smoke API: health, farm clássica antiga, BUY/EQUIP de uma coleção, visita sem `owned*`.
5. Deploy **cliente** web (WebP + menu).
6. Smoke UI: menu Decorações, compra, equipar, visita, zoom casas.
7. Opcional: Safari Simulator no macOS CI/local.

### Transição
- Servidor novo + cliente antigo: campos extras ignoráveis; clássico.
- Cliente novo + servidor antigo: sem ações de decoração → clássico/fallback.
- Não misturar rollback de servidor com cliente novo por longo período.

### Rollback sem perder ownership
1. Reverter **somente o cliente** se o bug for visual/UI — compras já gravadas em `farm_decorations` permanecem.
2. Se precisar reverter servidor: **não** dropar `farm_decorations`; manter DDL e código de leitura mesmo se BUY/EQUIP forem desligados temporariamente.
3. Nunca republish com catálogo que remova IDs já vendidos sem política de degradação (hoje `State` exige IDs conhecidos).
4. Fundos (`farm_backgrounds`) não entram no rollback de decorações.

### Monitoramento
- Erros 4xx em `BUY_DECORATION`/`EQUIP_DECORATION`
- 5xx / falhas de TX em `farm_decorations`
- Relatos de prévia em branco (cerca) e cache mobile

## Pendências não bloqueantes

- Pendência artística da casinha oriental (orientação/enquadramento desejado pelo design)
- Safari iOS Simulator / iPhone real sem evidência nesta máquina
- 25 trailers Co-authored-by Cursor (informar no PR; sem rewrite)
- Confirmação humana para push/PR/deploy
