# Decoration System V1 — Plano de implementação

> **Estado:** Tasks 1–6 entregues; **Task 7 revisão consolidada** com correções locais (prune onload, cache de prévia, enquadramento de capturas). Aguarda aprovação final. Preços locais propostos — confirmação definitiva do proprietário ainda pendente.
>
> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task after approval. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expandir o menu Decorações em quatro categorias independentes (Cenários, Casa principal, Casa do cachorro, Cercas), com catálogo, prévia, compra, aplicação, propriedade permanente, persistência, visitas e retorno gratuito ao clássico — **somente no cliente Web**.

**Architecture:** Reutilizar o padrão já provado de fundos (`Backgrounds` + `farm_backgrounds` + `BUY_/EQUIP_BACKGROUND`) como template por categoria. Catálogos fechados no servidor (autoridade) e paths explícitos no cliente web. Casa, casinha e cerca mantêm geometria e ordem de desenho; só a textura muda. Assets pagos entram depois que o proprietário fornecer os PNGs definitivos.

**Tech Stack:** Java 21 (server + core quando estritamente necessário), TypeScript/Canvas (web), PostgreSQL/`JdbcOnlineStore`, Gradle, JUnit 5, testes Node/Playwright da web.

## Decisão arquitetural — WEB ONLY (substitui orientação desktop)

Registrada na Task 2 e válida para o restante do Decoration System V1:

- Escopo exclusivo do **Colheita Feliz Web**.
- **Não** implementar decorações no desktop Java/LibGDX nem no modo offline.
- **Não** modificar `Scenery.java`, `Pen.java`, `GameAssets.java` ou `FarmRenderer.java`.
- Backend Java e persistência online continuam autorizados; core compartilhado só se for estritamente necessário ao servidor/web.
- Preservar o desktop existente sem novas funcionalidades de decoração e sem busca de paridade.

### Layout de assets web (futuras coleções)

Após entrega oficial pelo proprietário, packs pagos entram em:

`web/public/assets/classic/decorations/<colecao>/{main-house,dog-house}.webp` e `{fence-post,fence-rail}.png`

Casas/casinhas pagas: WebP lossless exact; mestres PNG em `assets/designer-originals/decorations/` (fora do bundle). O clássico permanece em `classic/buildings/*` e `classic/fence/*`. Persistência: tabela `farm_decorations` + ações `BUY_DECORATION`/`EQUIP_DECORATION` no caminho transacional de recibo/lock/revisão.

## Revisão preliminar da Task 1 (evidências)

| Requisito | Evidência |
|---|---|
| Atomicidade débito + aquisição + aplicação | `OnlineGameService.decoration` debita a carteira e chama `tx.saveDecorations` dentro de `store.transaction` do `command`; farm/recibo na mesma TX. Teste `failedDecorationReceiptRollsBackBalanceAndOwnership`. |
| Compras concorrentes | `JdbcOnlineStore.transaction` trava `actor:`; teste `concurrentDecorationPurchasesChargeOnlyOnceAndSurviveReload` exige exatamente uma cobrança. |
| Retry / recibo duplicado | Mesmo `requestId` devolve a resposta idempotente (`assertEquals(bought, service.command(alice, buy))` em `buyApplyRejectsAndPreservesBackgroundsIndependently`). |
| `available=false` | `decoration` lança 400 `Decoração indisponível.`; fixture de teste `test_unavailable`; refs `*_ref` removidas na Task 4. |
| Fixtures só em teste | `Decorations.installTestFixtures` / `clearTestFixtures` chamados apenas em `DecorationsTest` e `DecorationsIntegrationTest`; produção nunca chama; flag default `false`. |
| Sem inventário de terceiros | Visita: só `active*Id`; `owned*Ids` e `decorationCatalog` omitidos (`oldAndNewAccounts…`, trecho visita em `buyApply…`). |
| Contas antigas | Sem linha em `farm_decorations` → `Decorations.State.initial()` / clássico (`oldAndNewAccountsDefaultToClassicWithoutPrivateCatalogOnVisits`). |
| `farm_backgrounds` intacta | Tabela e `BUY_BACKGROUND` inalterados; mesmo teste compra `savana` e mantém decorações. |

Nenhuma falha material encontrada na revisão; Task 2 segue sem commit corretivo.

**Spec:** este documento + escopo do projeto Decoration System V1.

**Base Git local:** branch `feature/decoration-system-v1` em `fcf91882e05c447cf7d0d1e2cf723414300ed4b2` (`origin/codex/online-core-compartilhado`, merge do PR #112). Sem upstream. Sem push.

**Nota de tracking:** o diretório `/docs/` está no `.gitignore` do repositório público. Este plano entra no commit via `git add -f` somente deste arquivo, sem alterar o ignore global nem versionar o restante de `docs/`.

## Global Constraints

- Trabalho exclusivamente local; nunca `git push`, PR, merge na default, deploy, Supabase remoto ou infra publicada.
- Identidade Git pessoal do proprietário no escopo local do repositório; validar `GIT_AUTHOR_IDENT` / `GIT_COMMITTER_IDENT` antes de cada commit; nunca identidade corporativa; nunca `git config --global`.
- Não gerar imagens substitutas nem alterar sprites originais; assets definitivos vêm do proprietário.
- Não definir preços definitivos sem aprovação (placeholders explícitos até lá).
- Preservar packs de fundo já comprados e a tabela `farm_backgrounds`.
- Fallback clássico para id desconhecido, asset ausente ou conta antiga.
- Domínio core independente de libGDX/Gson; não testar sobre save do jogador; save local v20 intacto nesta etapa (decorações V1 são online).
- Safari iOS: cache de prévia limitado; sem carregar catálogos inteiros de uma vez.
- Preservar testes e imagens de referência existentes.

## Review Focus

1. Conta antiga sem linhas novas deve renderizar clássico em casa/cerca e manter fundos comprados.
2. Compra duplicada / saldo insuficiente / aplicar sem ownership nunca debita nem muda estado.
3. Visita mostra só seleções ativas do amigo, nunca ownership/preço.
4. Asset faltando ou id inválido cai no clássico sem apagar o último frame válido.
5. Cerca continua montada por mourão+trilho nas mesmas âncoras; só as texturas trocam.

---

## 1. Estado inicial observado (análise)

### Git

| Item | Valor |
|---|---|
| Checkout de partida | `codex/melhorias-gerais` @ `c510131` (limpo) |
| Base pedida | `codex/online-core-compartilhado` |
| Base atualizada | `origin/codex/online-core-compartilhado` @ `fcf9188` (PR #112) |
| Branch criada | `feature/decoration-system-v1` (local, **sem upstream**) |
| Working tree na criação | limpo |
| Identidade local | `Lucas <92616676+dabb3@users.noreply.github.com>` (author e committer) |

### Como funciona hoje

**Cenários (já entregue):**

- Catálogo fechado em `web/src/background-catalog.ts` (11 packs; Natal fora).
- Servidor espelha ids pagos em `server/.../Backgrounds.java` com preço único `1000000` ouro.
- Ações `BUY_BACKGROUND` / `EQUIP_BACKGROUND` em `OnlineGameService` + whitelist em `Command`.
- Persistência `colheita.farm_backgrounds(owner, owned text CSV, active, updated_at)` com RLS.
- Fazenda própria: `activeBackgroundId`, `ownedBackgroundIds`, `backgroundPrice`.
- Visita: só `activeBackgroundId`.
- UI: carrossel em `web/src/main.ts` (`decorations()`), cache `decoration-images.ts`.
- Cena: `scene.ts` desenha fundo pelo pack ativo + fallback clássico.

**Casa / casinha / cerca (ainda fixos no clássico):**

| Peça | Web (`scene.ts`) | Desktop |
|---|---|---|
| Casa principal | `classic/buildings/main-house.png` em (735, 540), largura lógica 420 | `GameAssets.house` / `Scenery` mesmas âncoras |
| Casa do cachorro | `classic/buildings/dog-house.png` em (410, 556), largura 214 | `GameAssets.dogHouse` |
| Cerca | mourões+trilhos em listas BACK/FRONT hardcoded | `Pen` com `fencePost`/`fenceRail` |
| Pipeline web | `WebAssets.java` redimensiona casa 600px e casinha 320px | assets full em `assets/classic/` |

Não há compra, ownership nem persistência para casa/cerca. Desktop offline não tem menu Decorações; a autoridade online é o servidor.

### Testes relevantes já existentes

- `web/test/background-catalog.test.ts`, `decoration-images.test.ts`, trechos em `scene.test.ts`, `lifecycle.test.ts`.
- `web/e2e/farm.spec.ts` (compra/equipar fundo).
- `OnlineGameIntegrationTest` (compra, duplicata, saldo, visita, equipar sem ownership, default grátis).

---

## 2. Arquitetura proposta

### Princípio

Uma **categoria de decoração** = catálogo fechado + estado `(owned, active)` + preço (placeholder) + ações buy/equip + projeção na fazenda + texturas no render.

Categorias V1:

| Categoria | id lógico | Asset clássico | Notas |
|---|---|---|---|
| Cenários | `background` | packs dia/tarde/noite | já existe; só encaixar no menu por abas |
| Casa principal | `house` | `buildings/main-house.png` | 1 PNG por item; web ref 600×400 |
| Casa do cachorro | `dog_house` | `buildings/dog-house.png` | 1 PNG; web ref 320×213 |
| Cercas | `fence` | `fence/mourao.png` + `fence/trilho.png` | pack = par mourão+trilho; geometria `Pen`/`scene.fence` intacta |

### Decisão de persistência (recomendada)

**Manter `farm_backgrounds` intacta** e criar **`farm_decorations`** genérica:

```text
farm_decorations (
  owner uuid REFERENCES players(id),
  category varchar(40) NOT NULL,   -- house | dog_house | fence
  owned text NOT NULL DEFAULT '',  -- CSV de ids pagos, mesmo regex dos fundos
  active varchar(40) NOT NULL DEFAULT 'default',
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (owner, category)
)
```

Motivos:

- Zero migração destrutiva dos fundos já comprados.
- Contas antigas sem linha → `State.initial()` por categoria → clássico.
- Mesmo padrão de CSV/`owned`/`active` já testado.
- RLS/REVOKE no mesmo bloco de `JdbcOnlineStore.initialize`.

Alternativa rejeitada nesta V1: colunas novas em `farm_backgrounds` (mistura responsabilidades) ou JSON livre no snapshot da fazenda (duplica regra e complica visita).

### API / comandos

Estender o contrato sem quebrar clientes antigos:

| Ação | Uso |
|---|---|
| `BUY_BACKGROUND` / `EQUIP_BACKGROUND` | permanecem (cenários) |
| `BUY_DECORATION` | `itemId` + campo de categoria (ver abaixo) + `currency` GOLD |
| `EQUIP_DECORATION` | aplica clássico ou item owned da categoria |

**Campo de categoria:** reutilizar um campo já presente no `Command` se couber sem ambiguidade; caso contrário adicionar `decorationCategory` (ou `slot`) validado no servidor. Decisão fechada na tarefa de servidor, com teste de rejeição 400 para categoria/id inválidos.

Regras espelhadas de fundos:

- Clássico (`default`) nunca se compra; equipar é grátis.
- Compra debita placeholder, adiciona a `owned` e já aplica.
- Já owned / saldo baixo → `success=false` sem débito.
- Id desconhecido / moeda ≠ GOLD → 400.
- Transação única com débito, recibo e save (idempotência por `requestId`).

### Projeção JSON da fazenda

Própria:

- fundos: campos atuais preservados;
- novos: `activeHouseId`, `ownedHouseIds`, `housePrice` (e pares para `dogHouse` / `fence`).

Visita:

- só `activeHouseId`, `activeDogHouseId`, `activeFenceId` (+ `activeBackgroundId` já existente).

Preços e ownership nunca vazam na visita.

### Cliente web

1. Extrair catálogos: manter `background-catalog.ts`; adicionar `house-catalog.ts`, `dog-house-catalog.ts`, `fence-catalog.ts` (whitelist + paths explícitos, sem derivar nomes).
2. Menu Decorações: abas/segmentos **Cenários | Casa | Casinha | Cercas**; reutilizar carrossel, confirmação de compra, `DecorationImageCache` / `LatestDecorationPreview`.
3. Prévia de cerca: montar mourão+trilho em canvas pequeno ou composição estática; não inventar sprite único se o pack for o par.
4. `scene.ts`: paths de casa/casinha/cerca derivados dos ids ativos da fazenda **na tela** (própria ou visitada); fallback clássico se sprite falhar.
5. `types.ts`: campos novos opcionais.

Até os assets chegarem: catálogos podem listar só `default`, ou ids reservados com paths apontando ao clássico **somente se o proprietário autorizar placeholders de path** — padrão do plano: **não adicionar itens pagos sem PNG definitivo**.

### Desktop

- `GameAssets` / `Scenery` / `Pen`: aceitar texturas resolvidas por id (mapa id→Texture), default clássico.
- Sem loja offline nesta V1 (autoridade é online). Se o desktop não consome a projeção online, manter clássico; preparar injeção de textura para não travar paridade depois.
- Não alterar geometria (`POST_W`/`POST_H`, âncoras, listas BACK/FRONT).

### Core compartilhado

Hoje a regra de fundos vive no módulo `server`, não no `core`. V1:

- Preferir extrair um `DecorationCatalog` / `DecorationState` **puro Java** reutilizável (sem JDBC/libGDX) se isso evitar duplicar validação; senão, espelhar o estilo de `Backgrounds.java` por categoria no server e manter paths só nos clientes.
- Não colocar paths de PNG no domínio de cultivo/economia do save local.

### Assets e pipeline

Dimensões de referência web (quando os PNGs chegarem):

- Casa principal: 600×400
- Casa do cachorro: 320×213
- Mourão: 64×240
- Trilho: 256×34

Estender `WebAssets.java` para redimensionar variantes pagas no mesmo contrato. Build Pages continua consumindo arquivos já gerados em `web/public`. Não regenerar nem tocar nos sprites clássicos existentes além do necessário para copiar variantes novas.

### Preços

Manter fundos em `1_000_000` ouro (já em produção de comportamento). Casa / casinha / cerca: constantes nomeadas `PENDING_PRICE_APPROVAL` (ou valor temporário documentado) **bloqueadas para merge até o proprietário definir**.

---

## 3. Arquivos previstos

### Criar

- `docs/decoration-system-v1.md` (este plano)
- `web/src/house-catalog.ts`, `dog-house-catalog.ts`, `fence-catalog.ts` (quando houver itens)
- `server/.../Decorations.java` (estado genérico por categoria; `Backgrounds` pode delegar ou permanecer especializado)
- testes: `DecorationsTest` / extensão de `OnlineGameIntegrationTest`; testes de catálogo e cena web

### Modificar (na implementação, pós-aprovação)

| Área | Arquivos |
|---|---|
| Server | `Backgrounds.java`, `OnlineGameService.java`, `Command.java`, `JdbcOnlineStore.java` |
| Web UI | `main.ts`, CSS do carrossel/abas se preciso |
| Web render | `scene.ts`, `types.ts` |
| Web assets | `WebAssets.java`, cópia em `web/public/assets/classic/...` **só com PNGs oficiais** |
| Desktop | `GameAssets.java`, `Scenery.java`, `Pen.java` (injeção de textura) |
| Docs | `ONLINE.md` (contrato buy/equip/visita), trecho de design se o menu mudar |
| Testes | integration server, `lifecycle`/`scene` web, e2e farm |

Não modificar produção remota, migrations manuais no Supabase hospedado, nem save local do jogador.

---

## 4. Persistência — alterações necessárias

1. `CREATE TABLE IF NOT EXISTS ...farm_decorations` (+ CHECK de category, regex de owned, default active).
2. Incluir tabela no loop RLS/REVOKE.
3. `Tx.decorations(owner, category)` / `saveDecorations(...)`.
4. `persist(...)` da fazenda: ler as três categorias; visita omite owned/price.
5. Compatibilidade: ausência de linha = clássico; `farm_backgrounds` continua fonte dos cenários.
6. Nenhuma conversão de legado v1–v18; nenhuma mudança no formato de save desktop v20.

---

## 5. Riscos técnicos

| Risco | Mitigação |
|---|---|
| Duplicar regra buy/equip em 4 cópias | Um `DecorationState` genérico + catálogos por categoria |
| Payload/memória Safari com mais prévias | Manter cache pequeno; aquecer só vizinhos da categoria ativa |
| Drift de geometria casa/cerca | Não alterar coordenadas; só path/Texture |
| Assets atrasados | Implementar contrato+UI+testes com clássico; ids pagos entram com PNG oficial |
| Preço errado em produção | Placeholder + gate de aprovação humana |
| Cliente antigo ignora campos novos | Campos opcionais; ações antigas intactas |
| Checkout criou tracking remoto | Removido (`git branch --unset-upstream`); nunca `push -u` |

---

## 6. Estratégia de testes

### Servidor (JUnit)

- [ ] Catálogo conhecido / id inválido → 400
- [ ] Compra ok debita, owns, aplica
- [ ] Saldo insuficiente sem débito
- [ ] Compra duplicada sem débito
- [ ] Equip sem ownership falha
- [ ] Equip `default` grátis
- [ ] Persistência após “logout/login” (novo service/store na mesma DB de teste)
- [ ] Conta sem linhas de `farm_decorations` → clássico
- [ ] Visita expõe só actives
- [ ] Fundos existentes regressão total (`OnlineGameIntegrationTest` atual)

### Web

- [x] Abas isolam índices/confirmação por categoria
- [x] Cena usa ids da fazenda visitada (Task 2)
- [x] Fallback asset/id desconhecido
- [x] Cache de prévia não explode com troca rápida de aba
- [x] Regressão fundos (`background-catalog`, `lifecycle`, `scene`)

### Desktop / visual

- [ ] `visualReview` sem regressão de referência quando só clássico — **fora do escopo WEB ONLY**
- [ ] Com textura injetada (fixture de teste), posições iguais — **fora do escopo WEB ONLY**

### Matriz manual pós-assets

Desktop, Chromium, WebKit, Safari iOS — compra, equipar, visita, fallback offline de imagem.

Preservar todas as imagens de referência existentes; novas só com aprovação explícita de baseline.

---

## 7. Sequência proposta de commits (pós-aprovação)

Commits locais incrementais, identidade validada a cada um:

1. **docs:** este plano (commit desta etapa).
2. **server:** `Decorations` + tabela + buy/equip + projeção + testes integration (ainda só clássico / sem itens pagos se assets não existirem).
3. **web types/catalog/scene:** consumir actives com fallback; testes de cena/visita.
4. **web UI:** abas no menu Decorações; reutilizar carrossel; testes lifecycle.
5. **desktop:** injeção de textura sem mudar geometria + teste/visual mínimo.
6. **assets:** quando o proprietário entregar PNGs — catálogo pago, `WebAssets`, public assets, preços aprovados, docs `ONLINE.md`.
7. **e2e/regressão:** farm.spec e checagens Safari conforme harness existente.

Nenhum commit desta lista (exceto o plano) antes da aprovação.

---

## 8. Tarefas detalhadas (após aprovação)

### Task 1: Modelo servidor e persistência

**Files:** `Decorations.java` (novo), `JdbcOnlineStore.java`, `OnlineGameService.java`, `Command.java`, `OnlineGameIntegrationTest.java`

- [ ] Red: testes de buy/equip/visita/compat para `house` (e esqueleto dog_house/fence)
- [ ] Green: tabela + state + comandos + projeção
- [ ] Confirmar regressão de `BUY_BACKGROUND`
- [ ] Commit local após validar identidade

### Task 2: Render web por ids ativos

**Files:** `types.ts`, catálogos, `scene.ts`, `scene.test.ts`

- [ ] Red: visita/própria desenham path por id; unknown → clássico
- [ ] Green: resolução de path; cerca usa par do pack ativo
- [ ] Commit local

### Task 3: Menu Decorações com categorias — ENTREGUE (web only)

**Files:** `web/src/decoration-menu.ts`, `decoration-catalog.ts` (fixtures visuais de teste), `main.ts`, `style.css`, `web/test/decoration-menu.test.ts`, `decoration-catalog.test.ts`, `lifecycle.test.ts`

- [x] Red: abas e ações por categoria
- [x] Green: UI + wiring `BUY_/EQUIP_DECORATION` / preservação `BUY_/EQUIP_BACKGROUND`
- [x] Commit local (sem push)

### Task 4: Desktop texture swap — FORA DO ESCOPO WEB ONLY

**Cancelada / não aplicar nesta V1.** Decisão WEB ONLY: sem `Scenery`/`Pen`/`GameAssets`/`FarmRenderer`.

### Task 5: Importar e testar 6 coleções (WEB ONLY) — ENTREGUE

Slugs: `floresta_encantada`, `jardim_oriental`, `mundo_dos_doces`, `planeta_alienigena`, `terra_vulcanica`, `tropical`.

- Assets do ZIP do designer em `web/public/assets/classic/decorations/<slug>/` (sem resize).
- Mundo dos Doces substituído pela versão 1536×1024 do ZIP (mesmos IDs).
- Catálogos: `Decorations.java` + `decoration-catalog.ts`.
- Evidências: `web/test-results/decoration-task5/` e ZIP `web/test-results/decoration-task5-captures.zip`.
- Detalhes: `docs/decoration-task5-collections.md` (force-add).

---

## 9. Fora de escopo desta V1

- Gerar ou editar arte.
- Publicar branch / PR / deploy.
- Alterar preços de fundos já vendidos sem pedido explícito.
- Loja de decorações no save offline desktop.
- Natal nos catálogos.
- Mudar layout do cercado ou posições das casas.

---

## 10. Critério de aprovação do plano

O proprietário confirma:

1. Persistência via `farm_decorations` + `farm_backgrounds` intacta.
2. Novas ações `BUY_DECORATION` / `EQUIP_DECORATION` (fundos antigos permanecem).
3. Itens pagos só após PNGs oficiais.
4. Preços de casa/casinha/cerca aguardam aprovação explícita.
5. Autorização para iniciar a Task 1.

---

## 11. Task 3 — Interface web (entrega)

### Arquitetura da interface

```
Decorações modal
├── tablist: Cenários | Casas | Casas do cachorro | Cercas
├── Cenários → BACKGROUND_PACKS + BUY_/EQUIP_BACKGROUND (inalterado)
└── MAIN_HOUSE | DOG_HOUSE | FENCE
    ├── buildingDecorationItems(farm, category)   // servidor = autoridade comercial
    ├── preview via decoration-catalog paths     // cliente = só assets
    ├── fence = composição mourão+trilho
    └── BUY_DECORATION / EQUIP_DECORATION
```

- Catálogo do servidor decide nome, preço, moeda, disponibilidade, propriedade e ativo.
- Whitelist visual (`hasVisualDecoration`) esconde ids sem arte conhecida, salvo ownership prévio (fallback clássico).
- Coleção `mundo_dos_doces` na whitelist; refs `*_ref` removidas na Task 4.
- Fixtures `test_*` só com `installVisualTestFixtures()` (testes); produção não instala.
- Dia/Tarde/Noite exclusivo de Cenários.
- Visita: botão Decorações oculto; `decorations()` no-op se `visited`.
- Ações desabilitadas enquanto `busy` / `api.pending`.

### Arquivos

| Arquivo | Papel |
|---|---|
| `web/src/decoration-menu.ts` | Itens do carrossel por categoria + rótulos de aba |
| `web/src/decoration-catalog.ts` | Fixtures visuais de teste + `hasVisualDecoration` |
| `web/src/main.ts` | Abas, prévia, confirmação, buy/equip |
| `web/style.css` | Abas + composição de cerca |
| `web/test/decoration-menu.test.ts` | Visibilidade, clássico, refs, snapshots antigos |
| `web/test/lifecycle.test.ts` | Fluxos UI Cenários + casas/cercas |
| `web/test/decoration-catalog.test.ts` | Fixtures opt-in |

### Investigação E2E — “Testar como Alice”

| Hipótese | Resultado |
|---|---|
| Regressão do Decoration System | **Não.** `e2e/farm.spec.ts` (mock em `:8080`) passa Chromium + WebKit. |
| `layout.spec.ts` sem API | **Sim — ambiental.** `beforeEach` clica “Testar como Alice” sem `page.route`; o cliente precisa de `GET http://127.0.0.1:8080/health` com `development: true`. Sem servidor local, o botão de login de desenvolvimento não aparece / o clique estoura timeout. |
| webServer Playwright | Sobe só `npm run serve` em `:5173` (assets estáticos). **Não** sobe a API Java. |
| Auth / PostgreSQL / env do projeto | Só necessários para `layout.spec` com API real; `farm.spec` isola com mock. |
| Seletores / imagens de referência | Não alterados para mascarar. 12 baselines existentes preservadas. |

Comparação isolada com `fcf9188` não foi necessária após confirmar que `farm.spec` na branch atual passa e o padrão de `layout.spec` (API viva) já existia na base.

**Decisão:** não remover testes, não inflar timeouts, não tocar baselines. Prosseguir com unitários + `farm.spec`. `layout.spec` / Safari iOS Simulator pendentes de ambiente com API em `:8080`.

### Capturas

Geradas em `web/test-results/decoration-task3/` (gitignored):

- `desktop-chromium-{cenarios,casas,cachorro,cercas}.png`
- `mobile-webkit-{cenarios,casas,cachorro,cercas}.png`

Evidência: quatro abas; Cenários com Dia/Tarde/Noite; cerca composta (mourão+trilho); clássico equipado.

### Testes executados

| Comando | Resultado |
|---|---|
| `npm test` (web) | 451 pass / 0 fail |
| `tsc --noEmit` / `build:local` | ok |
| Playwright `farm.spec` Chromium + WebKit | 8 pass / 4 skip (projetos/cenários esperados) |

### Testes não executados

| Item | Justificativa |
|---|---|
| `layout.spec` Chromium/WebKit/iPhone | Requer API `:8080`; ambiental; não mascarado |
| Safari iOS Simulator | Ambiente não provisionado nesta entrega |
| Compra E2E de pack pago real | Sem assets oficiais; coberto por fixtures unitárias |

### Confirmações obrigatórias

- **DESKTOP: SEM NOVAS IMPLEMENTAÇÕES**
- **PUSH: NÃO REALIZADO**
- **PULL REQUEST: NÃO CRIADO**
- **MERGE: NÃO REALIZADO**
- **DEPLOY: NÃO REALIZADO**

### Limitações / pendências

- Coleção 01 integrada na Task 4; preços definitivos ainda pendentes.
- `layout.spec` continua dependente de API local.
- Desktop permanece fora do escopo WEB ONLY.

---

## 12. Task 3.1 — Refinamento visual

### Ajustes

| Item | Mudança |
|---|---|
| Abas desktop | Grid 1×4 (mesma linha) |
| Abas mobile | Grid 2×2; rótulo curto `Casinhas` (aria-label completo) |
| Prévia cerca | 3 mourões + 2 segmentos × 2 trilhos; só menu; cena intacta |
| Navegação | Setas ocultas/`is-single` com 1 item |
| Legenda | Heading em grid; contraste maior; zoom inerte com modal aberto |
| Script | `web/scripts/decoration-menu-shots.mjs` + `npm run shots:decorations` |

### Playwright farm — 4 skips (Chromium+WebKit desktop)

1. Background animation — só `chromium-desktop`.
2. Placeholder de fundo — só `chromium-desktop`.
3–4. Baselines visuais mobile — só `webkit-mobile-large` (skip nos dois projetos desktop).

### Pré-requisito `layout.spec`

API de desenvolvimento em `http://127.0.0.1:8080` com `GET /health` → `{ "development": true }` (login “Testar como Alice”). O `webServer` do Playwright sobe só `:5173`.

---

## 13. Task 4 — Coleção Mundo dos Doces

### IDs e preços (locais / propostos)

| Categoria | ID | Nome | Preço GOLD |
|---|---|---|---|
| MAIN_HOUSE | `mundo_dos_doces` | Casa Mundo dos Doces | 750000 |
| DOG_HOUSE | `mundo_dos_doces` | Casinha Mundo dos Doces | 250000 |
| FENCE | `mundo_dos_doces` | Cerca Mundo dos Doces | 350000 |

Mesmo id por categoria (estado e ownership já são por categoria). Refs `main_house_ref` / `dog_house_ref` / `fence_ref` removidas — sem registros persistidos dependentes no ambiente local. Preços definitivos dependem de confirmação do proprietário.

### Assets oficiais

Pacote: `mundo-dos-doces-assets-v1.zip` → `web/public/assets/classic/decorations/mundo_dos_doces/`

| Arquivo | Dimensões | SHA-256 |
|---|---|---|
| `main-house.png` | 600×400 RGBA | `4bf79773e77dac125440a3f9013e4c7b01fe9476adf59969f33f6fa5ab0920b1` |
| `dog-house.png` | 320×213 RGBA | `9dada9b80e754f1c14bdb96eb12a5f39ba617a0b06b696bb103ffa82eff14f3b` |
| `fence-post.png` | 64×240 RGBA | `e54fefe8234fac5b0fcb3299b7382526b28b662ef85a3f8fafaac3cf75681a90` |
| `fence-rail.png` | 256×34 RGBA | `7e4a2128254c1445fd72aafa9332f4a03505bc0f6db0aeabe92d3f6c7b72b55b` |

Checksums conferem com `manifest.json`. Build `web/dist` copia bytes idênticos. ZIP e imagem de simulação fora do bundle.

### Arquivos

| Arquivo | Papel |
|---|---|
| `web/public/assets/classic/decorations/mundo_dos_doces/*.png` | Assets oficiais (inalterados) |
| `server/.../Decorations.java` | Catálogo produção disponível + fixture `test_unavailable` |
| `web/src/decoration-catalog.ts` | Whitelist visual + paths explícitos |
| `server/.../DecorationsTest.java` | Produção Mundo dos Doces |
| `server/.../DecorationsIntegrationTest.java` | Compra/visita/persistência da coleção |
| `web/test/decoration-catalog.test.ts` / `scene.test.ts` | Paths, fallback, geometria |
| `web/scripts/decoration-farm-shots.mjs` | Capturas Task 4 |
| `web/package.json` | `shots:decorations-farm` |

Geometria da cena intacta: casa (735, 420), casinha (214), cerca original.

### Capturas

`web/test-results/decoration-task4/` (gitignored), desktop Chromium + mobile WebKit:

- clássico dia; Mundo completo dia/tarde/noite; misto + savana; menus Casas/Casinhas/Cercas; visita ao amigo.

Transparência e posicionamento ok nas capturas; **sem alteração dos PNGs aprovados**.

### Testes executados

| Comando | Resultado |
|---|---|
| `:server:test` (Decorations + suíte) | ok |
| `:server:integrationTest` Decorations* | ok (PostgreSQL descartável `:55439`) |
| `:core:test` | ok |
| `npm test` | 452 pass / 0 fail |
| `tsc --noEmit` / `build:local` | ok; SHA-256 dos 4 PNGs idênticos no dist |
| Playwright `farm.spec` Chromium + WebKit mobile | ver Task 4.1 (corrigido) |
| Playwright `layout.spec` Chromium + WebKit desktop | ok com API `:8080` |

### Commits locais (Task 4)

1. `b391996` — Adiciona assets oficiais Mundo dos Doces.
2. `433d531` — Integra catálogo do servidor e catálogo visual Mundo dos Doces.
3. `2d9aff6` — Adiciona testes integrados da coleção Mundo dos Doces.
4. `8ccbda4` — Documenta Task 4.

Author/Committer: `Lucas <92616676+dabb3@users.noreply.github.com>`.

---

## 14. Task 4.1 — Validação final da primeira coleção

### Diagnóstico `shop-mobile-large` (297 px)

| Hipótese | Evidência |
|---|---|
| Preexistente em `fcf9188` | **Não.** Worktree isolado em `fcf9188` + mesmos Playwright/WebKit/viewport: **pass**. |
| Ambiental / intermitente | **Não.** Falha estável na branch; passa estável na base. |
| Introduzida pelo projeto | **Sim.** CSS Task 3.1 `body:has(#modal[open]) #game .camera-controls{visibility:hidden}` escondia zoom em **qualquer** modal (incl. Loja). Diff concentrado em ~380–420×660–740 (botões de câmera). |

**Correção:** classe `decorations-dialog` no modal Decorações; seletor `body:has(#modal.decorations-dialog[open]) …`. Baselines **não** alteradas. Após rebuild: `farm.spec` shop **pass**.

### Evidências visuais (coleção temática completa)

`web/test-results/decoration-task4.1/` + ZIP `decoration-task4.1-evidencias.zip` (gitignored).

Estado efetivo nas capturas Mundo:

- `activeBackgroundId = mundo_dos_doces`
- `activeMainHouseId = mundo_dos_doces`
- `activeDogHouseId = mundo_dos_doces`
- `activeFenceId = mundo_dos_doces`

Desktop Chromium + mobile WebKit: dia/tarde/noite; menu Casinhas com item Mundo; câmera mobile na cerca; disponível / confirmação / ouro insuficiente / adquirido+equipado; visita.

### Validação API real (sem mock de compra/equip)

1. Integração HTTP `mundoDosDocesHttpRoundTripKeepsSameItemIdIndependentPerCategory` — compra 750k+250k+350k, duplicata, equip clássico/reaplicar, visita, restart store.
2. Script `web/scripts/decoration-real-api-flow.mjs` contra API `:8080` + Postgres local: desconto total 1.350.000 (2000000→650000), ownership independente por categoria com mesmo `itemId`, persistência após GET.

### Safari iOS Simulator (pendente — Windows)

Em macOS, com API local e build web:

```bash
npm run build:local --prefix web
AUTH_MODE=development HOST=127.0.0.1 DATABASE_URL=jdbc:postgresql://127.0.0.1:55439/colheita_local \
  DATABASE_USER=postgres ALLOWED_ORIGINS=http://127.0.0.1:5173 ./gradlew :server:run
npm run test:safari:simulator --prefix web
```

Não acionar CI remota.

### Testes Task 4.1

| Comando | Resultado |
|---|---|
| `:server:test` / `:core:test` | ok |
| `:server:integrationTest` Decorations* | ok |
| `npm test` | 453 pass / 0 fail |
| `tsc` / `build:local` | ok |
| `farm.spec` Chromium+WebKit | 15 pass / 9 skip |
| `layout.spec` Chromium+WebKit desktop | ok (API `:8080`) |
| Safari iOS Simulator | pendente (host Windows) |

### Confirmações

- **DESKTOP: SEM NOVAS IMPLEMENTAÇÕES**
- **PUSH: NÃO REALIZADO**
- **PULL REQUEST: NÃO CRIADO**
- **MERGE: NÃO REALIZADO**
- **DEPLOY: NÃO REALIZADO**

### Commits locais (Task 4.1)

1. `b6b62ec` — Corrige regressão shop-mobile-large nos controles de câmera.
2. `9fe1149` — Adiciona evidências e validação HTTP da Task 4.1.
3. *(este commit)* — Documenta Task 4.1.

ZIP evidências: `C:\Users\lcsc2\Downloads\decoration-task4.1-evidencias.zip` (também em `web/test-results/`, gitignored).

### Pendências

- Preços definitivos do proprietário.
- Safari iOS Simulator em macOS.
- Revisão artística (ver Task 5).

---

## 15. Task 5 — Seis coleções

### Commits locais

1. `f26b74c` — Importa assets das 6 coleções.
2. `6205a2f` — Atualiza catálogos server/web.
3. `c1c69cc` — Expande testes e script de shots.
4. *(este commit)* — Documenta Task 5 + achados artísticos.

### Testes

| Comando | Resultado |
|---|---|
| `:server:test` | ok |
| `:core:test` | ok |
| `:server:integrationTest` Decorations* | ok (`TEST_DATABASE_URL` :55439) |
| `npm test` | 453 pass |
| `tsc` / `build:local` | ok |
| `layout.spec` Chromium+WebKit desktop | 7 pass / 7 skip |
| `farm.spec` Chromium+WebKit | 12 pass |
| Fluxo HTTP real Mundo dos Doces | ok |
| Compra multi-coleção / duplicata / insuficiente | ok |
| Safari iOS Simulator | não executado (Windows) |

### Arte (sem correção nesta task)

- **jardim_oriental / dog-house:** entrada parece frente/direita; clássico favorece abertura à esquerda. Evidência: `decoration-task5/jardim_oriental/desktop/full-day.png`.

### ZIP

`web/test-results/decoration-task5-captures.zip` (22 PNGs; gitignored).
