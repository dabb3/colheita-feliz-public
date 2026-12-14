# Online com amigos

O desktop continua disponível. O servidor online cria fazendas novas e não importa saves locais. O piloto admite 20 participantes ativos no total, incluindo o dono, por convite aceito. O limite é definido no backend e exige publicar a API atualizada para mudar em produção; enviar apenas o link comum da página não autoriza uma conta nova. O cliente TypeScript/Canvas usa a mesma economia Java no servidor.

## Publicar a compra de rações em lote

Publique primeiro o backend com suporte a `quantity` em `BUY_FEED`.
Depois publique o frontend. Clientes antigos que omitem `quantity`
continuam comprando uma unidade por comando. O cliente novo só envia
`quantity` acima de 1, então compras unitárias também funcionam numa API
anterior ao lote.

## Testar o servidor

### Ambiente local em um comando

Na raiz do repositório, execute `./dev.sh`. O script inicia o PostgreSQL 17
com `docker compose`, compila e sobe a API e o cliente Web. Abra
`http://127.0.0.1:5173`; a API fica em `http://127.0.0.1:8080`.
Requer Docker Compose, JDK 21, Node 24, npm e curl. A primeira execução instala
as dependências Web e pode baixar dependências Gradle. O banco fica em um volume
Docker local e continua ativo ao encerrar o script com Ctrl+C; use
`docker compose stop postgres` para pará-lo. As contas de desenvolvimento são
Alice (`dev-alice`) e Bob (`dev-bob`).

### Latência e medição

Para comparar ações sem usar fazendas pessoais, `LATENCY_BENCHMARK=once` habilita
um ensaio interno após o startup. Não cria endpoint HTTP. São 24 cenários com
participantes sintéticos e três amostras após um aquecimento por cenário. Cada
amostra roda em uma transação sempre revertida; fixtures e resultados não são
commitados. A limpeza de recibos do ensaio restringe-se ao ator sintético.
O ensaio usa uma conexão enquanto roda e deve ser habilitado apenas durante
diagnóstico controlado; remova a variável após a comparação para não repetir
trabalho nos próximos restarts. Logs `LATENCY_BENCHMARK` incluem apenas rótulos,
tempos e escopo, sem dados dos jogadores.

O tempo desse ensaio mede o serviço/transação após preparar o fixture e antes do
rollback: exclui setup, autenticação, rede do navegador, BEGIN/lock inicial e
commit. Não apresente esses valores como tempo de clique até resposta. O cliente
também registra no console `Colheita API timing` quando a API envia Server-Timing:
rota com UUID substituído, ação e durações. Não registra corpo, token ou saldo.

O servidor reutiliza conexões PostgreSQL com HikariCP 7.0.2: máximo de quatro,
mínimo de uma ociosa, espera por conexão de até cinco segundos e renovação após
dez minutos. O pool é encerrado com a API. TLS `verify-full`, transações, locks,
rollback e validação remota da sessão continuam ativos. O Session pooler do
Supabase não substitui este pool: a aplicação também precisa reaproveitar sua
conexão TCP/TLS até ele.

O servidor inclui `requestLease` com o próximo identificador nas respostas de
fazenda própria e nas respostas persistidas das mutações. O cliente valida UUIDv7
e validade com o cabeçalho `Date` do servidor e reutiliza essa reserva sem outro
GET de emissão no fluxo normal. O replay mantém a resposta completa idêntica,
incluindo a reserva. APIs antigas ou reservas expiradas usam o GET como fallback.
O identificador é consumido uma vez e descartado depois de
30 segundos sem uso. A intenção é gravada antes do POST; retries continuam usando
exatamente o mesmo identificador e corpo. Falha da antecipação não impede a
próxima tentativa. Não existe fila de ações econômicas offline.

Dentro de cada transação, a linha do participante já bloqueada com `FOR SHARE`
é reutilizada, com invalidação após escritas e sem cache entre pedidos. O refresh
pula o UPDATE do nome quando não mudou. Limpeza limitada e contagem de recibos
usam uma consulta; as escritas de fazenda(s) e recibo usam um único comando SQL
com CTE. Locks, limite de recibos, expiração e replay continuam autoritativos.
Uma transação com escritas adiadas sem recibo completo é revertida.

Respostas bem-sucedidas da API incluem `Server-Timing`, em milissegundos:
`auth` (Supabase Auth), `db_connect` (aquisição no pool), `db` (transação) e
`app` (processamento até enviar a resposta, incluindo as etapas anteriores).
`db` inclui esperas por locks e viagens SQL; não significa apenas CPU do banco.
Esses números não incluem a viagem de rede do navegador. As métricas não levam
tokens, SQL nem dados do jogador. Compare no painel Network do navegador após
aquecer a API; `/health` não mede autenticação nem banco.

Em 31/10/2026, antes desta correção, Amigos levou 2.335 ms até mostrar a lista
na sessão real, por observação da interface. O health acordado havia respondido
em 173–203 ms. Esses valores são uma amostra, não percentis nem uma promessa de
ganho. A melhora em produção depende de publicar cliente e API e repetir o
ensaio. Hospedagem e regiões não foram alteradas.

Requer JDK 21, Gradle Wrapper e PostgreSQL 17 descartável. Nunca aponte os testes para dados pessoais. A integração exige banco `colheita_test` em localhost e cria schemas exclusivos por caso.

```powershell
docker run --detach --rm --name colheita-online-qa --publish 127.0.0.1:55439:5432 --env POSTGRES_HOST_AUTH_METHOD=trust --env POSTGRES_DB=colheita_test postgres:17-alpine
$env:TEST_DATABASE_URL='jdbc:postgresql://127.0.0.1:55439/colheita_test'
.\gradlew.bat build :server:integrationTest
```

`GeneralImprovementsIntegrationTest` cobre os cinco protetores: recusa de compra
por ouro sem débito e compra por verdes. Também furta produtos VIP entre dois
jogadores e verifica `SELL_ITEM`, `SELL_ITEM_ALL` e `SELL_ALL` sem assinatura,
comparando cotações com saldos e estoques persistidos. A repetição do mesmo pedido
é verificada antes e depois de reabrir a conexão, sem novo pagamento ou débito.

O modo sem senha acima é exclusivo do banco descartável, exposto apenas em localhost.

```powershell
$env:AUTH_MODE='development'
$env:HOST='127.0.0.1'
$env:DATABASE_URL='jdbc:postgresql://127.0.0.1:55439/colheita_test'
$env:DATABASE_USER='postgres'
$env:ALLOWED_ORIGINS='http://127.0.0.1:5173'
.\gradlew.bat :server:run
```

No desenvolvimento, `Bearer dev-alice` e `Bearer dev-bob` representam duas contas fixas. Apenas Alice começa autorizada; Bob precisa aceitar seu convite. O servidor recusa bind público nesse modo. Nenhuma rota concede saldo, XP ou altera o relógio.

## Configuração de produção

Preparação alternativa da API em São Paulo, sem deploy ou gastos autorizados: [Fly.io GRU](FLY.md). O piloto continua no Render até concluir medições e aprovar a troca.

Construir com `docker build -t colheita-server .`. O runtime inclui somente Java, core, catálogo e servidor. Configurar no provedor, nunca no repositório:

- `AUTH_MODE`: `production` (padrão).
- `OWNER_USER_ID`: UUID da conta Google previamente criada no Supabase Auth.
- `DATABASE_URL`: conexão JDBC PostgreSQL com `sslmode=verify-full` e CA confiável.
- `DATABASE_USER` e `DATABASE_PASSWORD`: credenciais exclusivas do servidor.
- `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`: projeto Auth e chave pública.
- `ALLOWED_ORIGINS`: origens HTTPS exatas, separadas por vírgula.
- `PORT`: porta fornecida pelo host; `HOST` usa `0.0.0.0` em produção.

O servidor valida cada sessão em `/auth/v1/user`, antes de consultar recibos ou dados. Schema `colheita` tem RLS sem políticas para clientes e privilégios públicos revogados. Não exponha credenciais SQL ou chave de serviço ao navegador. Use uma conta SQL exclusiva capaz de criar o schema privado, sem acesso aos demais schemas.

Convites são de uso único e expiram em sete dias. Amizade exige aceite. A revogação administrativa desativa o participante em `colheita.players` e também bloqueia reenvio de pedidos anteriores. Não há painel público de administração.

Ao abrir a própria fazenda, o servidor atualiza o nome público pelo perfil autenticado no Supabase. Isso substitui o nome inicial do dono e acompanha mudanças de perfil. O nome é limitado a 40 caracteres, sem controles; participantes desativados continuam bloqueados.

## Consistência e operação

Na visita a amigos, a toolbar oferece **Lançar inseto** e **Lançar erva**, cada qual com uma tentativa consumível global por jogador a cada 3 horas reais; aplicação bem-sucedida e tentativa válida bloqueada por proteção consomem esse prazo. Selecione a ferramenta e depois uma planta em crescimento já regada. A [regra de pragas entre visitantes](docs/game-rule.md#131-pragas-lançadas-por-visitantes) define elegibilidade, coexistência e limpeza. As ferramentas normais do dono continuam removendo as pragas. Não há custo, estoque consumível ou recompensa por lançar pragas, nem compartilhamento de limite com o furto ou com a outra espécie de praga.

As ações `SPREAD_INSECTS` e `SPREAD_WEEDS` são exclusivas de `POST /v1/farms/{owner}/visit-actions`. Exigem amizade ativa, revisão da fazenda e da temporada; não são aceitas na rota própria. A inicialização cria de forma aditiva e idempotente a tabela privada `colheita.pest_cooldowns`, com chave `(actor, kind)` e `last_applied_at`, RLS e revogação de privilégios como nas demais tabelas. A aplicação e o prazo são gravados na mesma transação do recibo e das fazendas, sob os locks existentes. Rollback desfaz ambos; replay não renova a janela. O horário não vem do cliente e a expiração de recibos não remove os limites.

Incluir `pest_cooldowns` nos backups/restaurações do schema. Jogadores sem registro começam com as duas aplicações disponíveis. Não há mudança no snapshot ou save desktop v20: as pragas usam o estado já persistido. Publicar a API atualizada antes do frontend; clientes antigos continuam funcionando, mas não mostram os novos botões. Não executar versões antigas e novas da API simultaneamente durante a troca. A tabela não deve ser apagada num rollback; código anterior deixa de aceitar as novas ações e deve ser acompanhado pelo rollback do frontend.

`CLEAN_WEEDS` e `CLEAN_INSECTS` também são exclusivas da rota de visita, com as mesmas validações de amizade, revisão e recibo, e aceitam terreno protegido sem revelar a proteção. A inicialização cria de forma aditiva e idempotente a tabela privada `colheita.cooperative_xp`, uma linha por `actor` com `day` (UTC) e `xp`, RLS e revogação como as demais. O orçamento de 20 XP cooperativo por dia é lido e incrementado na transação do recibo, sob o lock do ator; um novo dia substitui o total anterior. Incluir `cooperative_xp` nos backups. A projeção própria passa a trazer `cooperativeBonus` (`green`, `done`) e a missão `nature` com `progress`/`target`. `FEED_ANIMAL` também é exclusiva da rota de visita: recebe `itemId` (tipo de animal) e o campo opcional `feedId` (`growth` ou `producer`, aceito somente nessa ação), não usa terreno nem `harvestRevision`, gasta ração do visitante e usa o mesmo orçamento `cooperative_xp`; a missão `animals` também aparece na projeção. Snapshots online ganham as chaves aditivas `nature`, `animals` e `cooperative-bonus` nos mapas de missões; o save desktop v20 não muda e recusa essas chaves. Um rollback da API ignora e descarta essas chaves ao salvar, perdendo apenas o progresso cooperativo do dia.

A limpeza da infestação lançada pelo próprio visitante é permitida, mas não concede XP, missão ou bônus e não consome o orçamento cooperativo. A tabela privada e aditiva `colheita.pest_origins` guarda uma linha por `(owner, plot_id, kind)`, com autor, revisão da temporada e instante exato da chegada (`arrived_at` em texto ISO, sem perder nanossegundos). Só aplicações bem-sucedidas registram autoria; o recibo, a praga, o cooldown e a origem são gravados na mesma transação. A limpeza bem-sucedida remove a origem. Reinfeção natural ou nova temporada não herdam autoria antiga. A tabela tem RLS e privilégios revogados como as demais, deve integrar backups do schema e não muda snapshots ou o save v20. Pragas antigas sem origem registrada mantêm a recompensa normal; rollback de código preserva a tabela, mas desativa essa fiscalização.

Na lista **Amigos**, cada cartão oferece só **Visitar fazenda**. O presente parte da fazenda visitada: durante a visita, o menu superior mostra apenas **Minha fazenda**, **Amigos** e **Presentear** (ícone `presente.png`, cópia transparente de 112 px de `asset_presente.jpg` em `web/public`), sem atalhos para Loja, Depósito, Tarefas, Eventos ou terras; no mobile em retrato, Amigos volta à barra porque Mais fica oculto. A barra inferior de ações da visita não muda. Presentear abre um compositor exclusivo do dono da fazenda visitada, com avatar, sementes em estoque e rodapé fixo; o histórico de recebidos não aparece nessa lista. O compositor consulta `GET /v1/gifts`, o estoque próprio e a projeção pública do destinatário antes de habilitar o envio. Falhas de consulta mantêm o amigo fixo e oferecem revalidação local; se já houver um recibo pendente, a recuperação fica disponível mesmo quando a consulta secundária falhar. Um recibo pendente para outro amigo só é recuperado na fazenda dele.

O furto online segue o limite global da [regra de furto](docs/game-rule.md#13-furto-de-temporadas): uma tentativa consumível por jogador a cada 3 horas reais, independentemente da fazenda. Sucesso e tentativa válida impedida por animal protetor, com ou sem mordida, gastam a vez. Ações inelegíveis e tentativas nos cinco minutos de exclusividade do dono não consomem o prazo; ajuda com amor também não o consome.

### Timers privados das ações sociais

O snapshot autenticado próprio (`GET /v1/me/farm` e `reply.farm` nas ações de
visita) inclui `socialCooldowns` com `stealNextAt`, `insectsNextAt` e `weedsNextAt`.
Cada valor é um instante UTC ISO-8601 de último uso + 3h, ou `null` se nunca usado.
Um instante passado indica disponibilidade. Fazendas visitadas, perfis públicos e
amigos não recebem esse objeto. A leitura acontece na transação atual, com o mesmo
relógio do serviço usado para `serverTime`. Falhas por proteção já devolvem o novo
prazo; replay retorna o recibo original e não renova nenhum horário.

A barra usa `serverTime` ancorado em `performance.now()`. Só furto e lançamento de
cada praga ficam cinza durante a espera, com contador no próprio botão. `aria-disabled`
mantém foco e consulta por toque, clique, Enter ou espaço; consultar informa a espera
sem enviar tentativa. O limite exato libera automaticamente. O agendador atualiza
somente os estados existentes, preservando foco, sem reconstruir a barra por segundo
nem consultar a API a cada tick. Seleção, ações no terreno e entradas por teclado
também verificam disponibilidade. Um pedido em trânsito ou incerto continua pendente
até a confirmação do mesmo recibo. Dados ausentes, relógio inválido, suspensão ou
reconexão exibem “Verificando…” até uma leitura autorizada. Troca de conta descarta
o relógio e o agendador; respostas antigas não reduzem prazos já conhecidos.

Publicar **API primeiro e frontend depois**. Não há migração, reset ou escrita nos
registros antigos: uso há 4h fica disponível; uso há 2h mantém 1h restante. A API nova
aceita clientes anteriores. O frontend novo diante de API antiga mantém estado neutro
e não supõe disponibilidade. Presentes continuam 24h; prioridade do dono, proteção,
mordida e demais regras não mudam. Não misturar binários de API com intervalos distintos.

Antes disso, cada temporada tem uma janela exclusiva de cinco minutos para o dono após amadurecer. O servidor deriva o instante efetivo dos dados de crescimento já persistidos, considerando água, solo seco, pausas e fertilizantes; não conta desde o primeiro acesso à fazenda. O dono pode colher na hora. O visitante recebe mensagem com o tempo restante, sem consumir seu limite diário. Ao completar cinco minutos, ainda precisa cumprir as demais condições de furto. A temporada seguinte ganha outra janela. Não há campo novo no save nem migração de snapshots; plantas existentes usam seu histórico de crescimento e não recebem cinco minutos extras por causa do deploy.

A inicialização cria, de forma aditiva e idempotente, `colheita.theft_cooldowns` (`actor` e `last_stolen_at`), com RLS e privilégios públicos revogados como nas demais tabelas privadas. Não altera snapshots ou o save desktop v20. Jogadores sem registro começam com furto disponível; não há reconstrução retroativa de furtos anteriores à implantação. Incluir essa tabela no backup/restauração do schema. Não apagar registros para limpar recibos: expiração do recibo não libera o limite.

O lock transacional por ator serializa a leitura do prazo, a transferência, a gravação do horário e o recibo. Um rollback desfaz todos esses efeitos; replay retorna a resposta original sem renovar o prazo. Logout e reinício não removem o registro. Publicar a API atualizada é necessário para ativar a regra; versões antigas não a aplicam, portanto não manter versões antigas e novas atendendo simultaneamente durante a troca. Rollback para código anterior também remove a fiscalização, mesmo preservando a tabela.

Comandos carregam UUID único e revisão decimal em string. A API registra recibo e mudanças na mesma transação. Repetir o mesmo pedido retorna o resultado gravado; trocar conteúdo com a mesma chave retorna 409. Visitas alteram as duas fazendas atomicamente, com locks ordenados. IDs de ação vêm de `GET /v1/request-id` autenticado e contêm o horário do servidor (UUIDv7). Repetições são aceitas por 24 horas; IDs antigos, futuros ou expirados retornam 410 sem executar, inclusive após a remoção do recibo. O cliente deve atualizar a fazenda para conferir o resultado antes de iniciar outra ação. Não gere um novo ID automaticamente para uma intenção cujo resultado continua desconhecido.

Os recibos recebem `expires_at` e são limpos em lotes de até 1.000, com locks ignorados por outros limpadores. Cada participante pode manter até 1.000 recibos válidos na janela de 24 horas; o limite recusa novas ações antes de alterar o jogo, mas permite repetir recibos existentes. A inicialização mantém a atualização idempotente da tabela de recibos e cria a tabela de limite de furto descrita acima; não muda snapshots nem saves locais. IDs UUIDv4 usados no protótipo anterior deixam de ser aceitos; consulte a fazenda para confirmar seus efeitos e não os converta em IDs novos.

Tempo, saldos, XP, proteção e sorteios pertencem ao servidor. Visitantes recebem apenas a projeção pública, sem o campo `protected` dos terrenos nem outra indicação de quais terras estão protegidas; a web só desenha cadeados na própria fazenda. Os animais, seus estados e horários continuam públicos para visualização e alimentação: permitem inferir a quantidade de proteção, mas não a seleção aleatória dos terrenos cobertos. Ocultar essa quantidade não faz parte do contrato atual. O relógio local controla a aparência dia/noite e a trilha ambiente, sem alterar a economia.

### Presentes de sementes

Em **Presentear**, o destinatário fica fixo pelo ID do dono da fazenda visitada. O compositor seleciona inicialmente a primeira semente positiva, permite de 1 a 5 unidades conforme o estoque e mantém Cancelar/Enviar no rodapé. A entrega é imediata, sem etapa de aceite, e fica registrada como `DELIVERED`. Cada par remetente → destinatário aceita um presente a cada 24 horas corridas pelo relógio do servidor. O destinatário precisa cumprir os requisitos de plantio da semente: nível mínimo e, para sementes VIP, cartão VIP ativo. Enviar não concede XP nem verdes e não conta para tarefas.

Cancelar, X e Escape fecham o compositor, mantêm a visita à fazenda do amigo e devolvem o foco ao botão Presentear. O envio confirmado também retorna à visita e exibe o aviso. Durante POST ou recuperação, esses fechamentos ficam bloqueados. Respostas ambíguas mantêm o recibo e oferecem recuperação com o mesmo `requestId`; sair do compositor não cancela a operação. Se estoque, prazo ou requisitos não puderem ser revalidados, o estado permanece desconhecido e o novo envio fica bloqueado até consulta bem-sucedida. Respostas tardias após logout ou navegação para outra janela são descartadas.

- `POST /v1/gifts` com `requestId`, `recipientId`, `cropId` e `quantity` retorna `result` e a fazenda atualizada do remetente. Quantidade fora de 1–5 ou semente desconhecida retorna 400; destinatário que não é amigo ou é o próprio jogador retorna 404; conta inativa retorna 403. Estoque insuficiente, requisito do destinatário, capacidade e limite de 24 horas retornam `result.success=false` sem alterar as fazendas.
- `GET /v1/gifts` lista até 50 presentes recentes em `received` (`senderId`, `senderName`) e `sent` (`recipientId`, `recipientName`), com `cropId`, `quantity`, `createdAt` e `state`.

Com o limite atual de 20 participantes, cada jogador pode enviar até 19 presentes e receber até 19 em qualquer janela de 24 horas. Esses 38 registros cabem no histórico de 50 usado para indicar o bloqueio por amigo; ampliar o limite de participantes exige rever essa relação. O servidor continua sendo a autoridade do prazo.

A transferência retira lotes do remetente na mesma ordem do plantio e os adiciona ao destinatário preservando moeda, custo e marcação VIP. A ação usa o recibo por `requestId`, os locks ordenados das duas fazendas e uma única transação: a consulta do limite, a gravação do presente e as duas fazendas são confirmadas juntas. Replay devolve a resposta original sem nova transferência. O destinatário recebe uma notificação na caixa já existente; ela usa o tipo `CHRISTMAS_GIFT` e o cursor de furto para não alterar o formato de snapshot, e não gera Web Push.

A inicialização cria, de forma aditiva e idempotente, `colheita.seed_gifts` (`id`, `sender`, `recipient`, `crop_id`, `quantity` entre 1 e 5, `created_at`, `state`) com índices por par e por destinatário, RLS e privilégios públicos revogados. Incluir a tabela no backup. Rollback de código desativa a rota e preserva a tabela; as notificações já gravadas continuam legíveis pela versão anterior.

Antes de publicar: validar duas contas, configurar Google OAuth e redirects, testar restauração de backup PostgreSQL e conferir limites gratuitos vigentes. Proposta: Cloudflare Pages para arquivos, Render para API e Supabase para PostgreSQL/Auth. Nenhum deploy realizado. Serviços gratuitos podem suspender por inatividade ou atingir quotas.

Backup usa `pg_dump` do schema `colheita`, guardado fora de artefatos públicos. Restaurar primeiro em banco isolado e conferir participantes, fazendas e recibos. Para rollback de código, guardar a imagem anterior e preservar compatibilidade do schema. Mudanças futuras de schema exigem migração explícita e backup.


## Cliente web

Requer Node 24. As dependências são locais e fixadas no lockfile.

```powershell
npm.cmd ci --ignore-scripts --prefix web
npm.cmd test --prefix web
npm.cmd run build:local --prefix web
npm.cmd run serve --prefix web
```

Abra `http://127.0.0.1:5173`. Entre como Alice, crie um convite em Amigos e abra o link em outra aba como Bob. Bob só recebe fazenda depois de aceitar. Loja, ferramentas, depósito, animais, alimentação, fertilizantes, VIP, tarefas, expansão e visitas usam a API. Há lista de terras acessível pelo teclado. Atalhos B/V abrem loja/depósito e 2–8 selecionam as ferramentas do tutorial. T/F3 não existem no online.

Uma compra cujo resultado ficou desconhecido bloqueia novas ações até confirmar a mesma requisição. O navegador guarda somente essa intenção por conta e aba, além da sessão Auth; não guarda um save econômico. Não limpe o armazenamento da aba enquanto houver ação pendente. Faça login novamente com a mesma conta se a sessão expirar. Sem conexão, novas ações ficam indisponíveis.

O build Web copia os assets de `assets/classic`, `assets/sounds` e `web/public`, nessa ordem; as cópias otimizadas em `web/public` substituem somente os arquivos publicados. O MP3 diurno original permanece em `assets/sounds/farm_loop.mp3`; a cópia Web estéreo em `web/public/assets/sounds/farm_loop.mp3` usa 128 kb/s e preserva a duração inteira. Para regenerá-la com FFmpeg: `ffmpeg -i assets/sounds/farm_loop.mp3 -map 0:a:0 -vn -map_metadata -1 -c:a libmp3lame -b:a 128k web/public/assets/sounds/farm_loop.mp3`. FFmpeg não é necessário na CI. O build valida o pacote final e recusa qualquer arquivo acima de 25 MiB, limite por asset do Cloudflare Pages, indicando seu caminho e tamanho. As imagens carregam conforme o cenário ou a loja precisa. A pasta completa de arte vai ao host estático; não é baixada inteira no primeiro acesso. Dia/noite segue o relógio local; crescimento e tarefas usam tempo UTC do servidor. A previsão sem nova rega pode exceder a duração nominal porque solo seco cresce mais devagar.

### Enquadramento e interface principal

O navegador ajusta o mundo lógico de 1600 × 900 inteiro à área disponível, preservando as proporções da casa, dos terrenos e dos animais. Espaços externos usam o fundo do período como decoração; não repetem as faixas verdes da janela Desktop. Cliques, hover e dicas usam a mesma transformação após redimensionar. Clicar fora do mundo não envia ação.

Em janelas de até 1100 px de largura, o cabeçalho e a barra de ferramentas reservam espaço para a cena. O tutorial acompanha a altura do perfil. O atalho **T** abre a lista acessível de terras em todos os tamanhos; a HUD e os Ajustes não têm botão ou lista duplicada. Em telas estreitas, os terrenos ficam menores para manter a fazenda inteira visível; use essa lista para selecionar cada um com alvos maiores. As oito ferramentas mantêm botões de 53 × 53 CSS px e ícones de 38 px (cerca de 20% maiores); sementes e fertilizantes mostram o estoque selecionado.

O perfil usa os ícones originais de ouro/verdes e mantém os valores decimais recebidos. Durante visitas, mostra o nome visitado e os saldos do próprio jogador. A barra de XP usa o renderizador compartilhado da interface; preços, recompensas e elegibilidade continuam autoritativos no servidor.

O perfil usa branco com opacidade de 65%, o tutorial mantém 82%, e a barra inferior usa vidro escuro translúcido com ferramentas sem blocos opacos. Ouro e verdes ficam lado a lado. **Missões** usa a prancheta exportada do mesmo gerador do Desktop. Os sprites de terreno têm margens transparentes diferentes; o cliente normaliza seu corpo opaco para o losango clicável e desenha todos os terrenos antes das plantas. A planta morta usa o centro da arte recortada, largura de 86 unidades e base 10 unidades abaixo do centro do terreno, como no Desktop; a faixa inferior assimétrica das folhas não desloca sua âncora.

Os avisos de ação ficam acima da altura real da barra de ferramentas; a bandeja de sementes/adubos reserva espaço acima do aviso. Textos longos têm altura limitada e rolagem, sem cobrir as ferramentas. Falhas de conexão antes do login continuam visíveis.

Clique no avatar ou em **Ajustes → Trocar avatar** para escolher entre três avatares masculinos, três femininos e a foto da conta Google, quando disponível na sessão. A escolha é salva por conta neste navegador, sem sincronização com outros dispositivos ou com a lista de amigos. Não há upload nem gravação no Auth/banco. Imagem ausente ou com erro volta ao original; a política de imagens permite somente o host Google `https://lh3.googleusercontent.com` além dos assets locais. Autenticação, scripts e origens de conexão permanecem iguais.

O menu usa `amigos.png` para Amigos e permite duas linhas em Minha fazenda. O cursor padrão usa uma cópia recortada de `cursor-action.png`, reduzida a 32×32; o ícone Selecionar da barra continua `hud/cursor-ui.png`. Sobre o cenário, o ponteiro acompanha a ferramenta selecionada, incluindo o tipo de fertilizante e as ferramentas de visita, com hotspot central e assets de 32×32. Selecionar restaura a seta; menus mantêm a seta padrão. Avisos comuns e de nível usam fundo com opacidade de 78%; todos os diálogos usam fundo de 65% e cabeçalho de 40%, incluindo Missões, Depósito, Loja, Amigos e Ajustes. Cartões e painéis internos também são translúcidos. Somente os fundos são translúcidos, preservando texto e controles legíveis. `WebAssets.java` gera as cópias otimizadas dos ícones e avatares a partir dos originais.

Atualizações da Loja e do Depósito preservam a posição de rolagem e o controle focado. Se o item desaparecer ou ficar indisponível, o foco vai para Fechar. Trocar de categoria começa no topo. Uma venda confirmada depois de fechar o Depósito não reabre a janela.

Ao receber respostas fora de ordem, o cliente mantém a revisão econômica mais recente. Apenas no empate da revisão e do dono, compara `serverTime` para não voltar a uma projeção temporal anterior. Horários ausentes ou inválidos conservam o comportamento de aceitar a resposta recebida no empate; uma revisão maior sempre vence. UUID, corpo de retry e autoridade do servidor permanecem iguais.

Verifique com `npm.cmd test --prefix web`, `npm.cmd run typecheck --prefix web` e `npm.cmd run build:local --prefix web`. Os testes de viewport cobrem 390 × 844, 1024 × 600, 1280 × 1024, 1366 × 768 e 2560 × 1080. A revisão manual deve conferir tooltip, nome/saldos longos, bandejas, teclado, visita e modal nessas dimensões. Testes sintéticos não comprovam paridade funcional integral nem alterações já publicadas.

O cachorro mantém a mesma altura visível ao alternar entre parado e andando, usando a caminhada como referência; a pose de sono preserva sua proporção. Miniaturas do Caviar recortam as margens transparentes da arte final antes de ajustar a imagem ao cartão, inclusive na loja e no depósito. Os PNGs originais permanecem inalterados.

O piloto foi desenhado para Chrome/Edge em desktop, a partir de 1280×720. Não há promessa de suporte móvel ou reprodução visual idêntica ao desktop. Sons de ferramentas existentes são opcionais; novos sons de animais não foram gerados.

## Domingos de colheita

A partir de 22/11/2026, toda colheita própria válida de cultura comum recebe 2× XP aos domingos, de 00h até segunda-feira 00h exclusiva em America/Sao_Paulo. O servidor decide pelo horário da colheita, mesmo quando a planta ficou pronta antes do domingo. Se ficar pronta no domingo e for colhida na segunda, concede XP normal.

Todas as culturas comuns da loja participam; culturas VIP e sementes especiais Bronze, Prata, Ouro e Diamante ficam excluídas. Não há rotação. Nas temporadas seguintes, dobra o XP fracionário daquela temporada, sem bônus adicional por VIP. Moedas, produção, venda, furto e XP de outras ações não mudam.

A fazenda expõe sundayHarvestEvent com ID, estado, multiplicador, cropIds, timezone e datas startsAt/endsAt/nextStartsAt/nextEndsAt em ISO 8601. O menu Eventos mostra culturas, imagem, XP normal/dobrado e contagem baseada no serverTime mais tempo monotônico do cliente. Falha de atualização não bloqueia a fazenda. Não há botão de atualizar: a aba recarrega a programação ao abrir sem dados e em cada início/fim de evento, além do refresh global da fazenda. O mesmo diálogo tem a aba **Calendário Diário**, que substitui o antigo botão próprio do menu (também no Mais do mobile) e mantém o fluxo de resgate, a contagem até a meia-noite de São Paulo, o **Atualizar calendário** e a recuperação de recibo descritos em "Calendário de recompensas de login". Trocar de aba ou fechar o diálogo para o temporizador da aba anterior. Sem jobs ou migração de save.

## Publicação gratuita proposta

Os artefatos estão preparados, mas contas, OAuth e deploy externo ainda precisam ser configurados pelo responsável. Não ative planos pagos, cartão obrigatório ou pings para manter instâncias acordadas. Confira as quotas dos provedores no dia da publicação.

1. Criar projeto Supabase Free. Ativar Google em Auth e configurar cliente OAuth no Google Cloud, com callback do projeto Supabase. Configurar a origem final do site na lista de redirects do Supabase. Não colocar client secret do Google no código.
2. Preparar serviço Render **Free**, usando o Dockerfile da raiz. Anotar sua origem HTTPS. O primeiro deploy só estará pronto depois das variáveis de produção e do UUID do dono.
3. Preparar Cloudflare Pages Free com este repositório: comando `cd web && npm ci --ignore-scripts && npm run build`, saída `web/dist`, Node 24. Informar `PUBLIC_API_URL` (origem Render), `PUBLIC_SUPABASE_URL` e `PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Essas três configurações são públicas; nenhuma senha SQL/chave de serviço pertence ao build.
4. Publicar o cliente e entrar com Google. O botão de login permanece disponível mesmo antes de a API estar pronta. Conferir no Supabase Auth o UUID criado; esse será `OWNER_USER_ID` no Render. Não usar UUID fictício para bootstrap.
5. Configurar o servidor com a conexão PostgreSQL do pooler Supabase adequado ao host (IPv4 quando necessário), SSL, usuário/senha, projeto Auth e `ALLOWED_ORIGINS` exata do Pages. Publicar o servidor. Nenhum volume local guarda progresso online.
6. Validar login, compra, convite, aceite, visita e retomada após suspensão com duas contas reais. Salvar backup e testar restauração em banco isolado antes de compartilhar com amigos.

Não execute build:local no site publicado: ele só usa contas de teste e localhost. O build de produção recusa endpoints sem HTTPS e exige as três variáveis públicas. Render pode dormir e atrasar o primeiro acesso; Supabase Free também tem limites e regras de inatividade. O piloto usa requisições HTTP normais, sem websocket permanente.

### Arte e tamanho inicial

As variantes pequenas de ícones e casas em `web/public` são derivadas dos assets existentes. Para regenerar, com JDK 21 na raiz: `java web/scripts/WebAssets.java`. O build usa esses arquivos prontos e não exige Java no Cloudflare. O teste de payload confere todos os períodos do dia e reserva espaço para scripts/API; não mede latência em uma conexão real de 10 Mbps. A licença e atribuição do acervo original permanecem aplicáveis.


Fontes de hospedagem conferidas em 29/10/2026: [limites do Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/), [instâncias gratuitas Render](https://render.com/docs/free) e [Supabase Free](https://supabase.com/pricing). Render suspende a API após 15 minutos sem tráfego e pode levar cerca de um minuto para acordar. Supabase Free oferece 500 MB de banco e pausa projetos após uma semana de inatividade. Esses planos servem ao piloto e não garantem disponibilidade contínua.


### Validação do banco em produção

A URL JDBC deve ter `sslmode=verify-full`; `require` não autentica o servidor e é recusado. Forneça a CA do banco em um arquivo legível pelo processo, por exemplo `sslrootcert=/etc/secrets/root.crt`, usando o certificado do projeto no painel Supabase. A URL aceita somente `sslmode` e `sslrootcert`, sem parâmetros duplicados ou factories SSL customizadas. Usuário e senha ficam em variáveis próprias. Não desative a validação para contornar erros de certificado ou hostname.

Após aceitar uma visita sem mudança, as revisões das fazendas permanecem estáveis; relógio e atualização real de estado ainda podem mudar a revisão. Cada ação bem-sucedida continua sendo atômica.

### Revisão visual isolada do cenário web

Execute `npm.cmd run review --prefix web` e abra `http://127.0.0.1:5174/`.
A cena usa dados sintéticos, sem autenticação, API, save ou alteração de saldo.
Os links exibem dia, pôr do sol, noite, filhotes e jovens. Inclui plantas em cinco
estágios, seca, pragas, morte, produtos prontos e todos os animais.
O processo atende apenas localhost; encerre com Ctrl+C. O bundle fica em
`.tools/web-visual-review` e não integra o build publicado.

A apresentação usa altura por estágio das plantas, escala de crescimento dos
animais, sprites de pragas e produtos somente quando prontos. A colmeia permanece
fixa, com abelhas próximas. Em painéis estreitos, HUD e ferramentas ficam fora
do canvas para preservar a área das terras. Esta revisão não comprova animações
de caminhada, fluxo econômico ou concorrência; esses ensaios pertencem às etapas
seguintes da paridade web.

A amostra de HUD e loja usa os mesmos renderizadores HTML do cliente real:
carteira com avatar genérico, progresso de XP, saldos preservados como texto e
loja com dez itens por página. Bloqueios por nível, VIP e animal já comprado
ficam explícitos. O seletor de semente/adubo mantém teclado e ganha preview.
Na revisão isolada, os botões de compra exibem apenas mensagem de demonstração.
Paginação mantém foco e Escape fecha o dialog. Não confundir essa fixture com
teste multiplayer.

### Depósito e painéis contextuais

O depósito lista produtos e ração. Produtos indicam quantidades
por moeda de aquisição; vender um produto usa a operação existente para o estoque
daquele item. O depósito oferece venda unitária, por item e de todos os produtos.
Produtos VIP, inclusive furtados, podem ser vendidos sem assinatura. Compra e
plantio de sementes VIP continuam exigindo VIP ativo. Cada lote preserva sua moeda
e seus termos econômicos; o bônus de venda usa o perfil atual do vendedor.

O popup da planta informa temporada, estágio, condições e dois tempos com rótulos
distintos: com rega contínua e sem nova rega. Somente `CURSOR` abre a inspeção,
por hover, clique ou toque; selecionar outra ferramenta fecha o painel e cancela
a abertura pendente, preservando as ações na própria fazenda e nas visitas.
Até 1100 CSS px, o painel compacto fica fixo entre o cabeçalho e as ferramentas
quando há espaço para todo o conteúdo; no desktop,
acompanha a terra dentro da área visível. Em paisagem até 650 CSS px de altura,
usa duas colunas. O conteúdo não possui rolagem interna. A verificação visual
cobriu tamanhos de 320 × 568 a 1366 × 768 CSS px, em retrato e paisagem, com zoom
de página padrão. Quando a área entre o cabeçalho e as ferramentas ou uma bandeja
aberta for insuficiente, a inspeção ocupa o lugar da cena no fluxo da página:
cabeçalho, painel, bandeja e ferramentas ficam em sequência, sem sobreposição.
Apenas a página inteira pode rolar; o painel mantém a fonte e todo o conteúdo.
Fechar a inspeção ou escolher outra ferramenta restaura a cena. O mesmo fallback
atende uma área visual reduzida pelo zoom de página. Ao sair do fallback após um
redimensionamento, uma inspeção aberta por hover volta a fechar com a saída do
ponteiro; somente a abertura explícita por clique ou toque mantém a fixação.
A atualização recebida da API renova o painel mesmo com o cursor parado.

Clique em animal abre o alvo escolhido. Ações de alimentação, coleta ou venda
seguem espécie, estágio e estado projetados pelo servidor. Animais da fazenda
visitada são somente leitura. O painel aberto acompanha as atualizações periódicas,
preservando o foco quando a ação ainda existe. Percentual de fome não é exibido,
pois esse dado não integra a projeção atual.
Na cena, animal com fome (`HUNGRY`), inclusive jovens, protetores, a colmeia e
animais da fazenda visitada, ganha um halo vermelho que acompanha a silhueta do
sprite (sombra do canvas, isolada por `save`/`restore`). Ele substitui o ícone de
ração sobre o animal, pulsa de leve e fica parado com
`prefers-reduced-motion: reduce`. Animais prontos (`READY`) recebem o mesmo halo em
verde, tanto para coleta de produção quanto para venda adulta. Outros estados
ficam sem halo. O popup continua mostrando "Com fome" e Alimentar.
Para revisar, `npm run review --prefix web` mostra animais prontos e aceita `?hungry=1` para fome.

O pavão usa PNGs exclusivos do Web em `web/public/assets/classic/animals/pavao/`:
fechado 248 × 927 e aberto 984 × 941, RGBA com transparência real, sem redesenho.
O build aplica esse overlay após os assets compartilhados; o Desktop mantém seus arquivos.
A referência anatômica entre cabeça azul e pés mede 708/702 pixels, respectivamente,
projetados em 80 unidades. As âncoras (125, 927)/(490, 941) ficam em (1020, 280).
A cauda não define a escala. O sono mantém a arte compartilhada, normalizada por
765 pixels anatômicos para 52 unidades, com âncora (660, 1154). Durante o dia, a sombra
continua com largura efetiva de 15,6 unidades (referência corporal 24 multiplicada por 0,65).
No sono, a referência é 95% da largura desenhada: a sombra efetiva cobre 61,75% dessa largura,
centrada sob o corpo na âncora dos pés, próxima da proporção anterior de 49/80.
A interação usa o mesmo retângulo recortado e normalizado da pose efetivamente desenhada,
incluindo a cauda aberta e os limites assimétricos do sono. O alvo mínimo é 48 unidades;
no toque, expande até pelo menos 44 CSS px em cada eixo conforme a escala do canvas.
Essa expansão só vale quando nenhum alvo de outro animal foi atingido; terrenos mantêm prioridade.
As três poses usam o cache existente. Uma pose solicitada indisponível preserva a última
pose exibida, com a mesma sombra e interação. Outra pose disponível só inicia o fallback
quando ainda não existe pose anterior, tanto em atraso quanto em falha de carregamento.
O recorte alpha ocorre no carregamento, sem leitura de pixels por frame; a alternância
continua a cada quatro segundos. Verifique geometria, transparência, cache, noite e
mouse/toque com `npx.cmd --prefix web playwright test --config=web/playwright.peacock.config.ts`.
As capturas ocultam cabeçalho e ferramentas, preservando câmera e zoom para mostrar o animal inteiro.
Capturas adicionais mostram os limites do sprite e da interação nas três poses. Os testes
determinísticos cobrem atrasos/falhas entre as poses, cauda nas duas extremidades, laterais do sono,
alvos vizinhos, terrenos e toque mínimo. O E2E conta leituras de alpha por origem do canvas
temporário e sincroniza por frames; o carregamento tardio da vaca dormindo não altera a contagem do pavão.
Esse carregamento é retido somente após a inicialização, sem bloquear outro asset durante o bootstrap.
O CI executa essa suíte em seis perfis Chromium/WebKit. O cenário compartilhado
de halos também verifica as âncoras e a escala do pavão em 0/4/8/12 segundos e no sono,
tanto no Playwright quanto no job Safari iOS Simulator, sem novos baselines.

`npm run test:halos --prefix web` usa o cenário isolado, sem API ou saves, em
Chromium, WebKit desktop e WebKit iPhone. Exercita os dois halos em animais
parados, andando e dormindo, incluindo a colmeia pronta (`?ready=1`) e todos os
animais simultaneamente. Guarda screenshots e amostras de custo de renderização
por frame, com mediana e p95. Essas amostras não certificam FPS, consumo ou
desempenho em aparelhos físicos.

O job Safari iOS Simulator executa o mesmo cenário no Safari do simulador.
Playwright emula `prefers-reduced-motion`; no cenário Safari, o teste controla a
resposta dessa consulta de mídia para verificar o halo estático. Ele não altera
a configuração de acessibilidade do aparelho. Logs, screenshots e medidas ficam
nos artefatos do CI. WebKit local não substitui essa execução no Safari.

Tarefas usam cartões de estado e amigos usam nomes e botões de visita. Listagem,
criação e aceite de convite não preenchem nem fecham uma janela diferente após
resposta tardia. A revisão isolada apresenta esses painéis com dados sintéticos e
callbacks de demonstração. Validar economia e duas pessoas simultâneas continua
sendo parte dos ensaios de integração, com PostgreSQL descartável.

### Animações e áudio

- [ ] Abrir a ficha do animal ao clicar com o cursor no desktop. Deixar alimentação e coleta como ações explícitas na ficha.

Com o cursor selecionado, manter o mouse sobre um animal por 500 ms toca seu efeito uma vez. No celular, tocar no animal abre a inspeção e toca o efeito. Cada som novo interrompe o anterior. Os animais ficam silenciosos à noite e quando os efeitos estão desligados.

Animais móveis percorrem trajetos locais curtos, com repouso, orientação e quadros
de caminhada vinculados ao deslocamento. Pombo e colmeia permanecem fixos; pavão
alterna penas a cada quatro segundos. Pés, sombras e seleção usam a mesma posição
visual; produtos prontos continuam nas âncoras de produção. A cerca frontal separa
os cinco animais internos dos animais externos.

O relógio visual usa tempo decorrido, com atualização a30fps enquanto a aba está
visível e delta máximo de100ms. Não substitui o relógio autoritativo da API.
Noite local interrompe deslocamento e abelhas; retomar a aba não compensa tempo
visual oculto. Indicadores de rega, plantio, colheita e cuidados nas terras só
aparecem após sucesso confirmado, sem animar outra fazenda após sair da visita.

Ajustes oferece controles separados de música, efeitos e volumes, guardados na
chave local `colheita:audio`. Ambos começam desligados sem preferência anterior;
reprodução depende de interação do usuário. O toggle da toolbar controla efeitos.
Logout e aba oculta pausam música, ambiente, sons de animais e efeitos em andamento. Desligar Efeitos interrompe os sons desse canal imediatamente. A música usa `farm_loop.mp3` de dia e no pôr do sol e `noite.mp3` à noite. O controle Efeitos também regula a ambientação, com vento e pássaros de dia e grilos à noite. Os efeitos de ferramenta, furto e resgate tocam após a confirmação da API. Uma recusa do jogo toca o aviso de ação bloqueada. Quando a API confirma que uma planta própria passou de crescendo para pronta, toca um aviso por atualização, mesmo se várias plantas amadurecerem juntas.
Falha de storage, decoder ou autoplay não interrompe o jogo.

Na revisão isolada, Ajustes usa o player real e os botões Regar/Plantar/Colher
apresentam efeitos demonstrativos sem comandar a API. Para ouvir, habilite Efeitos
nos Ajustes antes de usar os botões. Audição subjetiva,
autoplay em Firefox/Safari e medição de fluidez em diferentes máquinas ainda
precisam de ensaio; testes automatizados não comprovam esses resultados.

## Relatório do período offline

Depois de 3 horas ou mais fora, a abertura da própria fazenda mostra o painel "Sua fazenda rendeu!" com colheitas, produtos, visitas, proteção, cuidados automáticos e pendências do período, antes das notas de atualização. O servidor guarda o relatório até o cliente confirmar a exibição. A regra completa está em [Relatório do período offline](docs/game-rule.md#19-relatório-do-período-offline). O painel usa a fonte Fredoka (OFL), servida localmente em `web/public/fonts`.

## Tempos exibidos no cultivo

A loja identifica o tempo nominal como duração com rega em dia e sem pragas. Solo seco cresce à metade da velocidade; ervas e minhocas pausam o crescimento. O popup separa o restante com rega em dia do restante sem nova rega. Cada cenário mostra sua própria previsão com data e hora locais, calculadas a partir do horário retornado pela API: uma mantendo a rega em dia e sem pragas; outra sem nova rega e sem novas pragas. O contador atualiza a previsão ideal conforme o crescimento real: ela permanece estável com solo úmido e acompanha o atraso enquanto a planta continuar seca. Pragas e plantas sem a primeira rega não exibem previsão de conclusão. Os textos usam os dados existentes da API; não alteram regras, preços, duração, relógio autoritativo ou saves.

## Calendário de recompensas de login

O backend aceita `CLAIM_LOGIN_REWARD` em `POST /v1/me/actions`. O cliente não escolhe dia, item, quantidade ou moeda: o servidor calcula uma data civil por `America/Sao_Paulo`, concede um prêmio por data e exige resgate manual. A sequência avança no próximo dia; uma falta reinicia no dia 1, inclusive quando o jogador abriu o jogo no dia perdido sem resgatar. O dia 30 seguido do próximo dia inicia novo ciclo. Retrocesso do relógio e segundo pedido na mesma data não concedem prêmio. As recompensas anteriores ficam no inventário/saldo.

| Dias | Ouro por dia |
|---|---|
| 1–6, 8–13, 15–20, 22–27 | 250, 500, 750, 1.000, 1.500, 2.000; repetir a sequência para cada faixa |
| 7, 14, 21, 30 | 1 Semente de Bronze, Prata, Ouro e Diamante, respectivamente |
| 28–29 | 2.500 e 3.000 |

O ciclo totaliza 29.500 ouro e quatro sementes. Bronze, Prata, Ouro e Diamante crescem em 24, 36, 48 e 72 horas; cada uma tem uma temporada e vende sua colheita por 5, 10, 15 e 20 moedas verdes, respectivamente, sem bônus VIP. A fórmula atual concede 36, 54, 72 e 108 XP; essas culturas ficam fora da rotação de eventos. Compra, presente e furto são bloqueados no domínio compartilhado online. Culturas e lotes têm origem explícita `LOGIN_REWARD`; snapshots que as contenham precisam continuar legíveis por qualquer binário de rollback.

A projeção da própria fazenda inclui `loginRewards` (`completedDay`, `nextDay`, `available`, `streakReset`, `nextResetAt` ISO UTC e 30 `rewards` com dia, tipo, moeda, valor e `itemId` para sementes). `nextResetAt` corresponde à próxima meia-noite de São Paulo. Após o dia 30, o próximo resgate é dia 1; na projeção do dia seguinte, `completedDay` volta a zero. Visitas a outras fazendas não incluem calendário ou progresso privado. Consultar a fazenda nunca concede prêmio. O bônus `dailyAllowance` de 100 ouro segue independente, usa UTC e mantém seu contrato atual.

A inicialização cria aditivamente e de forma idempotente `colheita.login_reward_progress` (`owner`, `last_claim_date`, `completed_day`, `cycle`, `total_claims`, `created_at`, `updated_at`), com chave estrangeira para participante, RLS e revogação de privilégios públicos, sem política de acesso direto. O lock da fazenda serializa o primeiro insert e as alterações seguintes. Progresso, ouro/semente, snapshot da fazenda e recibo confirmam ou revertem juntos; falha de capacidade da semente não avança o calendário. Replay do mesmo recibo devolve a mesma resposta, e reutilizar o UUID com outro conteúdo retorna 409.

Incluir `login_reward_progress`, `farms` e demais tabelas existentes nos backups/restaurações. Publicar primeiro o backend com o catálogo das quatro culturas disponível e só então habilitar os claims no cliente. Jogadores existentes começam disponíveis para o dia 1, sem prêmios retroativos. Em rollback, desativar o calendário no código/cliente e preservar a tabela, os lotes e a leitura dos snapshots com sementes premiadas; não reverter para binário que não reconheça esses itens. O bônus UTC não faz parte do rollback do calendário.

## Tarefas semanais

O botão Missões passou a se chamar Tarefas; identificadores, rotas e o asset `missoes.png` continuam iguais. A fazenda própria traz `weeklyTasks` com `weekStartsAt`, `nextResetAt` e `tasks` (`id`, `title`, `progress`, `target`, `rewardXp`, `done`). A visita não recebe esse campo.

A tabela privada `colheita.weekly_task_progress` guarda por dono `week_start` (sempre domingo) e os contadores `harvests` (até 12), `animals` (até 5) e `love` (até 30), com RLS e privilégios revogados como as demais, criada de forma aditiva na inicialização. O servidor conta `HARVEST` e `BUY_ANIMAL` bem-sucedidos em `POST /v1/me/actions` e `LOVE` bem-sucedido na rota de visita, para o visitante. Contador, XP, fazenda e recibo são gravados na mesma transação; o replay devolve o recibo sem contar de novo. A semana vira domingo 00:00 em `America/Sao_Paulo`; uma semana guardada mais nova que o relógio do servidor é mantida, sem voltar para a anterior. Rollback de código deixa a tabela sem uso.

## Conquistas e títulos

O botão Conquistas (ícone `conquistas.png`) abre as 40 conquistas de `conquistas.md`, em 9 categorias. A recompensa é só o título; liberado, nunca é revogado. No celular o botão fica em Mais, e na visita ele some como os outros painéis da própria fazenda.

A tabela privada `colheita.achievement_progress` guarda por dono os contadores `clean`, `plant`, `harvest`, `spread`, `steal` e `green_spent`, os ids liberados e `equipped_title`, com RLS e privilégios revogados, criada de forma aditiva. Os contadores só sobem depois de uma ação bem-sucedida, na mesma transação da fazenda e do recibo, então o replay não conta de novo:

- limpeza: `WEED` e `PESTICIDE` na própria fazenda e `CLEAN_WEEDS`/`CLEAN_INSECTS` em amigos, uma por ação; a limpeza automática do serviço VIP não conta;
- plantio: `PLANT`; colheitas: `HARVEST`; pragas em amigos: `SPREAD_INSECTS` e `SPREAD_WEEDS`;
- furtos: só `STEAL` com resultado `STOLEN`; bloqueio, proteção e mordida não contam;
- verdes gastos: soma dos débitos reais em verdes do comando (carteira), inclusive compras em lote, VIP, serviços e terrenos; nunca a diferença de saldo.

Esses contadores começam na implantação, sem retroatividade inventada. Nível, terrenos liberados e tipos de animal possuídos ao mesmo tempo são lidos do estado atual e liberam o título já na primeira leitura da fazenda.

`EQUIP_TITLE` com `itemId` igual ao id da conquista equipa um título liberado da própria conta; id desconhecido retorna 400 e título bloqueado retorna `result.success=false`. `CLEAR_TITLE`, sem outros campos, remove o título. A fazenda própria traz `achievements` (`id`, `category`, `categoryLabel`, `title`, `target`, `progress`, `unlocked`), `equippedTitleId` e `equippedTitle`. A visita e `/v1/friends` trazem só `equippedTitle`, que o cliente mostra como texto ao lado do nome, sem tirar o selo VIP.

## Decorações: fundos da fazenda

O botão Decorações (ícone `decoracoes.png`) abre um carrossel com um fundo por vez, setas, prévia de dia, tarde e noite e o estado Padrão, Não comprado, Comprado ou Equipado. O fundo clássico é grátis e padrão. Os outros dez (`inverno`, `outono`, `savana`, `cerejeiras`, `floresta_encantada`, `tropical`, `mundo_dos_doces`, `planeta_alienigena`, `terra_vulcanica`, `jardim_oriental`) custam 1.000.000 de ouro cada e trazem os três períodos. Os arquivos ficam numa lista fechada em `web/src/background-catalog.ts`, com os nomes reais, inclusive `backgound-inverno.png`; os fundos de Natal não entram.

`BUY_BACKGROUND` com `itemId` do pack (e `currency` ausente ou `GOLD`) debita 1.000.000 de ouro de uma vez, guarda o pack e já o aplica. Pack já comprado, `default` ou saldo menor retornam `result.success=false` sem cobrar; id desconhecido ou verdes retornam 400. `EQUIP_BACKGROUND` aplica de graça o padrão ou um pack da própria conta. A tabela privada `colheita.farm_backgrounds` guarda `owned` e `active` por dono, com RLS e privilégios revogados; conta sem registro usa o padrão. Compra, débito, recibo e fazenda vão na mesma transação, então retry e duas abas não cobram duas vezes.

A fazenda própria traz `activeBackgroundId`, `ownedBackgroundIds` e `backgroundPrice`; a visita traz só `activeBackgroundId`. A cena desenha o pack da fazenda que está na tela, no período do relógio local de quem olha, e usa o clássico enquanto o pack carrega ou se o id for desconhecido.

## Ajuda diária de 100 ouro

Tarefas oferece resgate manual de 100 ouro por dia UTC, sem acumular valores de dias ausentes e sem depender de saldo, nível ou VIP. O botão só aparece quando a API informa dailyAllowance; após o resgate fica bloqueado e mostra a próxima virada em data/hora local. Não há pagamento por GET, login ou tutorial, nem XP, verdes, itens ou progresso de tarefas. A regra fonte é a seção 12.1 de docs/game-rule.md.

CLAIM_DAILY_ALLOWANCE usa POST /v1/me/actions e os identificadores/revisões existentes. O backend define o valor; campos extras como amount são recusados. A tabela privada colheita.daily_allowances guarda somente actor e last_claimed_day, com RLS/revogação como as demais tabelas, criada aditivamente na inicialização. Crédito, último dia e recibo são confirmados na mesma transação, sob lock por ator e fazenda; replay não paga novamente e rollback desfaz tudo. A data usa UTC explícito e retrocessos não reabrem dias já pagos.

A consulta existente de fazenda usa LEFT JOIN para carregar o último dia, sem novo roundtrip SQL por ação. dailyAllowance (amount, available, nextResetAt) aparece somente na projeção própria. Não muda snapshot, save desktop v20 ou credenciais. Incluir daily_allowances e fazendas no mesmo backup/restauração; não apagar os registros ao limpar recibos ou fazer rollback. Jogadores sem registro começam com o resgate do dia disponível, sem pagamentos retroativos. Publicar API antes do frontend e evitar versões divergentes atendendo simultaneamente; a implantação cria estrutura, mas não distribui ouro.

## Inspeção de plantas com o cursor

Na própria fazenda e nas visitas, toque ou clique numa planta com o cursor selecionado para fixar o popup de crescimento.
Clique ou toque fora da planta para fechar o popup. Selecionar outra planta troca a inspeção.

A visita começa com o cursor Inspecionar plantas. Tocar numa planta abre e fixa o popup de crescimento, inclusive em celular; clicar com o cursor também inspeciona. A inspeção não envia ações sociais, mesmo em plantas prontas. Furto, amor e pragas exigem selecionar a ferramenta correspondente. As restrições continuam verificadas pelo servidor.

## Web Push: animais, eventos sociais e lote compartilhado

Furtos e pragas bem-sucedidos registram eventos privados na mesma transação da ação. O consumidor interno lê até 100 eventos por proprietário em ordem persistente, reservando entregas e avançando o cursor atomicamente. Reinício não repete reservas; rollback desfaz reserva e cursor.

Cada dispositivo possui baseline separado por categoria e vínculo. Opt-in, novo vínculo e reativação ignoram eventos anteriores; consentimento de plantas não habilita furtos ou pragas. A reserva verifica conta ativa, proprietário, vínculo, revisão e consentimento explícito. As tabelas privadas `social_push_devices`, `social_push_cursors` e `social_push_deliveries` usam RLS e revogação dos papéis públicos. `push_events.event_order` é aditivo; emissão e consumo usam o mesmo bloqueio por fazenda para preservar a ordem de commits.

Repetir a desativação de uma preferência na mesma revisão é idempotente. O marcador de confirmação permanece registrado; somente a combinação de categoria habilitada e marcador verdadeiro autoriza a reserva. Antes de ativar consumo em uma futura publicação, atualizar todos os produtores: versões antigas não usam o novo bloqueio de alocação. Preservar eventos, baselines, cursores e reservas em backup e rollback.

O trabalhador existente agenda plantas e animais com o navegador fechado e consome os eventos sociais. Antes de reservar, executa o avanço normal e o cuidador já contratado; produto recolhido pelo cuidador não gera aviso. Protetores não geram avisos de maturação. Alimentação insuficiente suspende a previsão sem inventar crescimento; alimentação, compras, coleta e mudanças de automação reconciliam o agendamento na gravação da fazenda.

`crop_push_jobs.last_batch_at` limita todas as categorias a um lote por proprietário a cada 60 segundos. A mesma transação grava cursores e reservas; cada dispositivo recebe no máximo uma tentativa por lote, contendo somente categorias consentidas. `crop_push_deliveries.types` identifica os tipos do envio e `social_push_deliveries.batch_id` associa os recibos sociais à reserva compartilhada. Falha de transporte ou reserva incerta não provoca reenvio após reinício. Reservas pendentes expiram em lotes limitados; respostas tardias não sobrescrevem estados terminais.

A limpeza automática remove até 100 entregas terminais por tabela e consulta, com mais de 30 dias desde a reserva. Recibos sociais exigem cursor já avançado sobre o evento. Eventos, cursores, baselines e recibos de testes permanecem como proteção anti-replay; não apagá-los manualmente. Novos eventos não armazenam coordenada, ação ou temporada em `metadata`. O protocolo conserva o lock global de inscrições para transferências entre contas; essa serialização durante avanço/persistência é um limite conhecido, detalhado em [Web Push 3](docs/web-push-eventos.md).

Com VAPID válido, a API disponibiliza as quatro categorias e inicia o mesmo trabalhador, limitado a dez fazendas por consulta de 30 segundos. Sem VAPID, inscrições/testes continuam indisponíveis e o trabalhador não inicia. Cada categoria começa desativada e exige escolha explícita. Nenhuma chave ou configuração de produção foi alterada nesta implementação.

Mensagens de uma categoria preservam o formato anterior; lotes mistos usam `BATCH`, tipos conhecidos e binding. O Service Worker exige consentimento literal para todos os tipos, revalida o vínculo antes/depois de exibir e assume as abas abertas após instalar a atualização. Logout offline e troca de conta continuam suprimindo mensagens antigas. Mensagens não incluem detalhes econômicos, identificação de amigos ou metadados dos eventos.

Antes de publicar, usar API e frontend compatíveis e atualizar todos os produtores. Não misturar servidores antigos com o consumo habilitado. No rollback, desligar primeiro os envios e preservar tabelas e cursores. Testes locais usam PostgreSQL descartável e transporte simulado; aceite do provedor não comprova entrega no aparelho.

## Fertilizantes e painéis móveis

O catálogo compartilhado define os seis fertilizantes da seção 5 de game-rule.md. Rápido, Super, Ultra e Mega são exclusivos de verdes; Amor custa ouro. Compras anteriores mantêm seu estoque, sem migração. Ultra reduz 9 horas e Mega reduz 14 horas da temporada atual; o excedente não passa à próxima.

A Loja tem as abas Sementes, Animais e VIP. A aba Sementes mostra os filtros Comuns e VIP e, abaixo deles, a seção Fertilizantes, visível em qualquer filtro. A antiga aba Meus animais saiu: cada animal continua abrindo seu painel ao ser clicado na fazenda.

`BUY_SEED` e `BUY_FERTILIZER` em `POST /v1/me/actions` aceitam o campo opcional `quantity`, inteiro de 1 a 99. Sem o campo, a compra é de uma unidade, como nos clientes antigos. Valor fracionário, fora da faixa, texto ou `quantity` em outra ação retorna 400. O servidor confere catálogo, origem de loja, nível, VIP, moeda, saldo e espaço no estoque antes de mexer na fazenda: debita preço × quantidade uma vez e credita o lote inteiro, ou recusa sem gastar nada. A quantidade faz parte do recibo: repetir o mesmo `requestId` devolve a mesma resposta e reutilizá-lo com outra quantidade retorna 409. A ração continua com compra unitária.

Amigos permite quebra dos nomes e botões em telas estreitas. O popup de planta respeita a viewport visível e o topo das ferramentas, acompanha zoom e permite rolagem quando necessário.
