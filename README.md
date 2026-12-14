# Colheita Feliz — Desktop e Web

Reimplementação independente e **não oficial** de um jogo de fazenda inspirado no Colheita Feliz clássico. O projeto oferece o jogo **Desktop em Java 21/libGDX**, um **cliente Web em TypeScript/Canvas** e uma **API online em Java 21**, que reutilizam o módulo de regras econômicas `core`.

## Visão geral

| Componente | Tecnologia | Situação |
| --- | --- | --- |
| Web | TypeScript, Canvas 2D, HTML/CSS, esbuild | Publicado no Cloudflare Pages |
| API | Java 21, módulo Gradle `server`, regras `core` | Hospedada no Fly.io, São Paulo (`gru`) |
| Contas e dados | Google/Supabase Auth e PostgreSQL Supabase | Fazendas online persistidas no servidor |
| Contingência da API | Render | Endpoint alternativo para rollback, sujeito a disponibilidade |

A branch padrão e branch configurada para publicação Web é `codex/online-core-compartilhado`. O Cloudflare Pages pode iniciar uma publicação após merges nessa branch. O Web usa fazendas próprias no banco Supabase e **não importa** saves Desktop. A versão online oferece login Google, convites, amigos, visitas e ações validadas pela API; A infraestrutura atual não possui alta disponibilidade e não há benchmark representativo para 10–30 jogadores simultâneos.

## Cliente Web: executar e testar

É necessário Node.js/npm. A partir da raiz do repositório, no Windows:

```powershell
npm.cmd ci --prefix web
npm.cmd test --prefix web
npm.cmd run typecheck --prefix web
npm.cmd run build:local --prefix web
```

O build local configura a API em `http://127.0.0.1:8080`. Para iniciar uma API local com contas de desenvolvimento e PostgreSQL descartável, consulte [ONLINE.md](ONLINE.md).

Os testes de navegador usam o cliente compilado, imagens reais e respostas de API sintéticas,
sem contas ou serviços de produção. No CI, os testes de integração e a API E2E usam
dois bancos PostgreSQL descartáveis separados. Após o build local acima, execute:

```powershell
cd web
npx.cmd playwright install chromium
npm.cmd run test:browser
```

No Linux, use `npx` e `npm`. O servidor de teste ocupa `127.0.0.1:5173` e precisa
dessa porta livre. O CI instala o Chromium com suas dependências de sistema e
salva traces quando um cenário falha.

### E2E WebKit e Safari

Playwright verifica os fluxos browser existentes em Chromium e os novos cenários de layout em Chromium desktop, WebKit desktop e WebKit com perfil iPhone. Esse perfil simula viewport e toque; não equivale ao Safari real do iOS. Instale os browsers com `npx --prefix web playwright install chromium webkit`. Inicie a API local conforme [ONLINE.md](ONLINE.md), rode os testes com `npm run test:e2e --prefix web`; a suíte já existente com API mock roda com `npm run test:browser --prefix web`.

No macOS, o Safari do iOS Simulator requer Xcode e runtime iOS. Com a API Java local e o cliente servidos, inicie também `npm run review --prefix web` em outro terminal (porta 5174), instale Appium/XCUITest e rode o fluxo real:

```sh
npx --yes appium@2.19.0 driver install xcuitest@9.10.5
npx --yes appium@2.19.0 --address 127.0.0.1 --port 4723
npm run test:safari:simulator --prefix web
```

O CI usa macOS 15, Xcode 16.4 e PostgreSQL 17 descartável. Os testes usam contas sintéticas e não acessam produção. Relatórios, traces, screenshots e logs ficam nos artefatos do CI por sete dias. O job Safari roda nos PRs e valida o Safari iOS Simulator; ele não bloqueia o deploy de produção.

O conversor centralizado combina `mobile: viewportRect`, `mobile: deviceScreenInfo` e os insets CSS `env(safe-area-inset-*)`. Um toque W3C inofensivo no botão Mais mede uma vez o pequeno offset entre a origem WebDriver e o conteúdo Safari; esse offset entra no conversor usado pelos gestos seguintes. O toque de terreno é enviado uma vez e o `pointerup` deve coincidir com o ponto CSS esperado, sem retry corretivo. O artefato `result.json` registra as duas geometrias e a medição. A automação exige coordenadas numéricas finitas e confirma eventos `pointerup` de toque observados no navegador. O cenário `released-pan` termina com `pointerup` via W3C Release Actions; ele não simula `pointercancel`. A unidade de `Scene` testa o tratamento do evento `pointercancel` diretamente.

As 12 referências PNG versionadas para comparação visual são capturas Playwright WebKit móvel em Linux e Windows; não existe baseline macOS/Safari Simulator. O CI compara com esses arquivos e permite no máximo 100 pixels com limiar de cor 0,1 por captura, sem atualizar snapshots automaticamente. Atualize as referências localmente e revise o diff quando uma mudança visual intencional exigir novos arquivos.

O cliente inclui um modo de revisão visual com dados sintéticos. Os menus de Loja, Depósito, Tarefas, Conquistas, Decorações, Eventos (com a aba Calendário Diário), Amigos e Ajustes são acessíveis por botões; regras e contrato online do calendário estão em [ONLINE.md](ONLINE.md). A seleção de avatar é uma preferência local por conta e dispositivo, não uma atualização do perfil no banco.

Para revisar as pragas, use `npm.cmd run review --prefix web` e abra
`http://127.0.0.1:5174/?pests`. Em viewport vertical, acrescente `&camera=left`
ou `&camera=right` para câmera aproximada. As pragas do terreno usam larguras
de 27 (erva) e 23 (minhoca) em unidades do mundo; respeitam movimento reduzido.
Comparações reais desktop/mobile e limites estão na
[revisão corretiva do PR #107](docs/visual-review/pragas-correcao/README.md).

| Tecla | Atalho no Web |
| --- | --- |
| `1`–`8` | Ferramentas da própria fazenda |
| `B`, `V`, `Q` | Loja, Depósito, Tarefas |
| `M`, `N` | Música e efeitos |
| `Esc` | Fechar janelas |

Os cursores acompanham a ferramenta selecionada; durante visitas, as ferramentas disponíveis mudam. Em telas pequenas, o cenário é reduzido para preservar a fazenda inteira, o que pode tornar os terrenos menores.

## Jogar

A fazenda começa vazia, no nível 1, com 500 ouro, 5 verdes e cinco terrenos em grama. Compre uma semente de nabo na loja e siga a orientação para arar, plantar, regar, esperar a maturação, colher e vender. O tutorial não concede bônus; cada ação mantém seu XP normal.

Duas tarefas fixas já contam durante o tutorial: cuidar da fazenda e realizar uma compra ou venda válida. Cada uma paga 1 verde por dia UTC, sem ouro, itens ou XP extra. Reabrir o jogo ou retroceder o relógio não reabre pagamentos antigos. Terrenos extras custam 50 verdes, mantendo a ordem e os requisitos de nível.

A curva exige `25 + 3 × (nível − 1)²` XP para o próximo nível e preserva todo excedente decimal. Níveis tabelados concedem apenas ouro e verdes. Um ensaio sem pragas, com nabo, animais e reinvestimento, chegou ao nível 30 em 31,333 dias com três visitas diárias; uma visita levou 64 dias e só plantas, 74,667 dias. São rotinas controladas sobre o domínio Java, sem VIP ou fertilizantes, não uma garantia de prazo para qualquer jogador.

A primeira rega inicia o crescimento. Terra seca reduz a velocidade; ervas daninhas e insetos pausam o crescimento até serem removidos (com os dois, só retoma após remover ambos) e não reduzem a colheita. Use herbicida e pesticida para removê-los. Cada temporada rende uma unidade; nas culturas com várias temporadas, a planta recomeça no estágio 1 após a coleta e precisa de nova rega. Retire a planta morta com a pá após a última colheita. Venda a produção no depósito. O saco de sementes da ferramenta de plantar mostra só as sementes que você tem; quando a escolhida acaba, passa para a próxima em estoque, e sem nenhuma ele indica a Loja ou as recompensas. As listas da loja rolam pela roda do mouse ou pela barra lateral arrastável. Sementes e colheitas têm filtros Comuns e VIP. Os fertilizantes (comum, rápido, super e do amor) ficam na seção **Fertilizantes** da aba Sementes da loja e são escolhidos pela bandeja da ferramenta 8. Sementes e fertilizantes são comprados de 1 a 99 unidades por vez, pelo seletor de quantidade de cada item. Cada planta aceita um por temporada, qualquer que seja o tipo; ele reduz o tempo restante da temporada atual (o excedente se perde) e só vale em planta regada, úmida e sem pragas. O do amor é só para a plantação de amigos.

A aba **Animais** rola uma lista de dez animais econômicos e cinco protetores. Cada tipo tem limite próprio de um animal, liberado por nível. Os dez animais econômicos podem ser comprados por ouro ou verdes; os cinco protetores, somente por verdes. Produtores chegam adultos e alimentados por 8 h; após uma coleta única, desaparecem e deixam uma unidade no depósito. Animais de crescimento chegam bebês, alimentados por 12 h; clique no adulto para vendê-lo. A loja também vende o adulto e os produtos na mesma aba.

A ração é genérica: crescimento custa 80 ouro e dura 12 h; produtor custa 120 ouro e dura 8 h. Clique no animal com fome para alimentar; uma refeição antecipada é recusada e não acumula tempo. A fome pausa o progresso, inclusive offline, sem reiniciá-lo. Dormir só muda a aparência. Protetores aceitam ambas as rações por 6 h; o clique usa primeiro a de crescimento, se disponível. Eles duram 30 dias reais desde a compra, sem revenda ou XP, e a fome não estende esse prazo. O Desktop calcula e persiste localmente a cobertura das terras. Amigos e visitas online são implementados separadamente no cliente Web e no servidor.

Os preços, tempos e rendimentos ficam em [crops.json](assets/data/crops.json); a progressão fica em [progression.json](assets/data/progression.json) e os animais em [animals.json](assets/data/animals.json). O jogo funciona sem dispositivo de áudio.

Uma fazenda nova começa com 500 moedas de ouro e 5 verdes. Saldos usam uma casa decimal; XP preserva frações. Produtos mantêm a moeda e o custo de aquisição da semente. A venda soma os lotes elegíveis por moeda, aplica lucro de 15% e arredonda o total para cima em uma casa decimal. Na aba **VIP**, 100 verdes compram 30 dias reais, acumuláveis; enquanto ativo, o lucro é 25%. Produtos VIP, inclusive furtados, podem ser vendidos sem assinatura e entram em **Vender tudo**. Comprar e plantar sementes VIP continua exigindo VIP ativo.

Produtos animais usam o custo e a moeda reais da aquisição do produtor. A ração comprada depois não muda essa base. A venda adulta usa a origem do próprio animal. Coleta e venda adulta concedem o XP da espécie uma única vez.

O fundo acompanha o horário real local do computador: dia das 06:00 às 16:59; pôr do sol das 17:00 às 18:30; noite das 18:31 às 05:59. Os animais dormem durante esse mesmo período noturno e acordam às 06:00. À noite, os passeios e a exibição da cauda do pavão param; as abelhas recolhem-se na colmeia. As poses de sono usam os sprites disponíveis no acervo. A troca é automática com o jogo aberto e não depende da aceleração por `T`, nem altera crescimento, recompensas ou o save.

O GitHub Actions executa build, testes, SpotBugs e JaCoCo em pushes da branch `codex/online-core-compartilhado`, tags e PRs para qualquer branch de destino. O Safari iOS Simulator é obrigatório no CI de PR. O deploy exige push protegido diretamente para `codex/online-core-compartilhado`, além de build aprovado; PRs e pushes de outras branches não fazem deploy. O SpotBugs roda como parte do `build` com `ignoreFailures = false`; achados novos quebram o build local e no CI. Warnings pré-existentes estão listados em `config/spotbugs/exclude.xml`, escopados por classe e método para não mascarar código novo. Os relatórios gerados pelo SpotBugs são publicados como anotações no PR via SARIF. Se uma falha anterior impedir a geração de um relatório, o CI pula apenas o upload correspondente. O JaCoCo gera relatório de cobertura em `build/reports/jacoco/test/`. Tags `vMAJOR.MINOR.PATCH` geram um Release com o ZIP e checksum SHA-256. Alterações de produção devem passar por Pull Request e revisão independente, conforme as regras ativas do GitHub.

## Licença

Todas as imagens desse projeto foram criados com Imagegen.

Os terrenos usam uma grade isométrica uniforme de 170 × 72 unidades, elevada para deixar a última fileira acima da barra de ferramentas. O desenho compensa as margens transparentes dos sprites com sobreposição entre os tiles; plantas, destaque e cliques acompanham a mesma projeção.

APENAS PARA USO NÃO COMERCIAL - Esse projeto tem por objetivo levatar um jogo do orkut por simples nostalgia de jogar Colheita Feliz novamente.

## Testes locais de navegador e servidor

### Windows (PowerShell 7)

Requisitos: Node.js 24, JDK 21, Docker Desktop com daemon Linux acessível e espaço para PostgreSQL 17 temporário. O repositório inclui um wrapper Gradle 8.14.5. O diagnóstico abaixo é somente leitura, salvo uma pequena prova de escrita removida no diretório Gradle configurado:

```powershell
pwsh -NoProfile -File scripts/doctor.ps1
pwsh -NoProfile -File scripts/doctor.ps1 -Json
```

Para testes Java incluindo integração, use o banco exclusivo criado pelo script; ele escolhe uma porta loopback aleatória, grava apenas em tmpfs e remove somente seu próprio container:

```powershell
npm ci --ignore-scripts --prefix web
pwsh -NoProfile -File scripts/test-local.ps1
# Opcional: force todas as tasks Gradle novamente
pwsh -NoProfile -File scripts/test-local.ps1 -RerunTasks
```

O script usa o JDK 21 indicado por `$env:JAVA_HOME` ou, se ausente, procura JDKs instalados em `~/.jdks` e diretórios comuns de fornecedores no Windows. O diagnóstico lista os JDKs instalados e mantém as verificações de permissões de Docker, WSL e processos filhos. O PostgreSQL descartável usa tmpfs de até 1 GiB; em falha, o script salva o log do container em `%TEMP%` antes de removê-lo. Ele remove somente o container criado pelo próprio teste. O Gradle usa o cache habitual do usuário em vez de criar um `GRADLE_USER_HOME` temporário novo a cada execução. `-RerunTasks` força todas as tasks Gradle a executar e leva mais tempo. Não use o banco de desenvolvimento do `compose.yaml` para esses testes.

### macOS (Safari iOS Simulator)

Requisitos: Xcode 16.4 com iPhone Simulator, Node.js 24, JDK 21, PostgreSQL 17 local descartável e Appium 2 com XCUITest 9.10.5. Com o simulador iPhone disponível e Appium iniciado em `127.0.0.1:4723`:

```sh
npm ci --ignore-scripts --prefix web
npm run build:local --prefix web
npm run test:safari:coordinates --prefix web
node web/e2e/safari-simulator.mjs --list
npm run test:safari:simulator --prefix web
```

Antes do último comando, deixe PostgreSQL 17, a API Gradle em `127.0.0.1:8080`, o cliente web em `127.0.0.1:5173` e Appium em `127.0.0.1:4723` rodando com o banco descartável. Inicie também `npm run review --prefix web` em outro terminal, na porta 5174; `E2E_REVIEW_URL` permite outro endereço local para o cenário dos halos. O teste do Simulator usa ações W3C de toque e coordena viewport, status bar e safe area via XCUITest e CSS. A emulação iOS/WebKit e o iPhone Simulator não substituem a validação em Safari num iPhone físico; esse teste precisa de dispositivo real e não é declarado como coberto por CI.

### WebKit móvel e referências visuais

```sh
npm ci --ignore-scripts --prefix web
npx --prefix web playwright install webkit
npm run test:browser --prefix web
npm run test:e2e --prefix web
```

`test:browser` usa API sintética em memória e não precisa de servidor. `test:e2e` também executa contra a API de desenvolvimento local em `127.0.0.1:8080`, ligada a um PostgreSQL temporário. Os perfis WebKit `webkit-mobile-compact` e `webkit-mobile-large` exercitam 320×568 e 430×932 CSS px. Eles são navegadores emulados. As referências de tela usam a plataforma do runner e ficam em `web/e2e/farm.spec.ts-snapshots/`; revise as imagens antes de atualizar referências.
