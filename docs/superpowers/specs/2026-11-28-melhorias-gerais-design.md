# Melhorias gerais — 28/11/2026

## Objetivo e aceitação

1. Protetores passam a ser vendidos somente por verdes. O catálogo e a API recusam ouro; animais já adquiridos permanecem válidos.
2. No cliente web, animais com status READY recebem halo verde usando o mesmo desenho, pulso e suporte a movimento reduzido do halo vermelho de fome. HUNGRY mantém vermelho; outros estados não recebem halo.
3. Qualquer jogador pode vender produtos VIP no depósito, inclusive os furtados. Comprar e plantar culturas VIP continuam exigindo VIP. Preços, moedas e termos dos lotes continuam preservados; o bônus depende do VIP atual.

## Abordagem

Reutilizar o catálogo compartilhado, a liquidação central de Market e o halo web existente. Remover também bloqueios e textos de venda nas interfaces e projeções afetadas. Não criar regras distintas para produtos furtados: a origem VIP restringe compra e plantio, não venda. Ocultar apenas os botões deixaria a API inconsistente; alterar somente a API deixaria o depósito bloqueado.

## Entrega e verificação

Um único PR de melhorias gerais, com base atualizada de codex/online-core-compartilhado. Cobrir recusa de compra em ouro, venda VIP sem assinatura (unitária e total), manutenção do bloqueio de plantio e estados do halo. Executar testes Java e web pertinentes, build e git diff --check. Verificar aparência quando o ambiente permitir. Não alterar save nem dependências.

## Limites

O halo solicitado reaproveita o efeito existente no cliente web. Não inclui redesenho do desktop ou migração de dados. O PR exige aprovação válida de outra pessoa para integração.
