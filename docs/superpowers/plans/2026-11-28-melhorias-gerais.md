# Plano de implementação — melhorias gerais

> Executar com a skill executing-plans, testes primeiro e revisão independente do diff ao final.

**Objetivo:** protetores somente por verdes, halo verde em animais prontos e venda de produtos VIP para qualquer jogador.

**Arquitetura:** reutilizar catálogo, Market e halo Canvas existentes. Preservar termos de aquisição e save v20.

**Tecnologias:** Java 21, JUnit 5, TypeScript, node:test e Canvas.

**Especificação:** ../specs/2026-11-28-melhorias-gerais-design.md (aprovada).

## Restrições e foco da revisão

- Não mudar dependências ou formato de save.
- Protetores antigos comprados em ouro devem reabrir.
- Venda parcial e total devem preservar moeda e quantidade.
- Plantio e compra VIP continuam restritos; bônus usa o perfil atual.
- READY e HUNGRY são estados exclusivos; respeitar movimento reduzido.
- Botões desktop não devem consultar preços ausentes.

## Etapas

- [x] Adicionar regressões em AnimalTest, AnimalSalePersistenceTest, MarketTest, VisitServiceTest, VisualInputTest e testes web de apresentação/depósito. Executar e confirmar falhas esperadas.
- [x] Remover GOLD dos cinco protetores em assets/data/animals.json; adaptar botões desktop aos preços disponíveis e fixtures de compra para verdes.
- [x] Liberar produtos VIP em Market.sellLots; retirar bloqueios e textos em ui-panels.ts, main.ts, presentation.ts, Hud e mensagem de GameState.
- [x] Estender o halo existente para READY verde, preservando pulso e vermelho em HUNGRY.
- [x] Atualizar docs/game-rule.md, docs/regras-de-negocio.md e docs/design.md.
- [x] Executar testes Java, testes e build web, build Java e diff --check; revisar aparência em fixture sintética.
- [x] Revisão independente somente leitura, corrigir achados confirmados, preparar commit e PR único para codex/online-core-compartilhado.

## Registro

Base atualizada: origin/codex/online-core-compartilhado em 7d9866c. Checkout inicialmente limpo, HEAD destacado. Branch de trabalho criada: codex/melhorias-gerais. RTK e runtime Graphify documentados não existem neste checkout; confirmar relações diretamente no código, sem instalar ferramentas. Usar JDK 21 existente em C:/Users/lcsc2/.jdks/corretto-21.0.12.1.


## Evidências e limites

Regressões reproduzidas antes das correções: compra de protetor em ouro, cotações VIP vazias, halo verde ausente e três falhas do depósito real em lifecycle.test.ts. Após as correções, 439 testes web passaram e build:local passou. Build Java e visualReview passaram; 50 cenas desktop foram capturadas. O harness web confirmou as cores verde/vermelha no Canvas, botões de venda VIP habilitados e preço do cachorro somente em verdes. Nenhum save de jogador foi usado.

Revisão independente somente leitura via subagente, configuração solicitada gpt-6.2-sol/high; a execução efetiva do modelo não é verificável independentemente. Achados confirmados foram corrigidos e conferidos. A busca final encontrou uma simulação de integração ainda usando ouro; a fixture agora compra por verdes e contabiliza esse gasto no CSV.

Integração PostgreSQL e Safari/iOS não foram executados localmente. Não há banco descartável configurado. O build de publicação exige variáveis públicas de ambiente; a validação web usou build:local, sem credenciais. Sem dependências ou mudanças de formato de save.
