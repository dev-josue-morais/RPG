# Livro de Regras — Sistema Próprio RPG, versão 1.0

Este livro descreve regras autorais do Mestre IA RPG. Não reproduz regras de outros jogos. A versão publicada é a referência inicial; cada campanha mantém um snapshot próprio, numerado e imutável.

## Testes

Quando uma ação tiver resultado incerto, o mestre define uma dificuldade e solicita um teste. O motor rola `1d20` e calcula:

`resultado = d20 + atributo + nível da perícia (se aplicável) + modificadores estruturados`

O teste tem sucesso quando o resultado é igual ou superior à dificuldade. A margem é a diferença entre resultado e dificuldade. Testes de atributo usam a característica diretamente; testes de perícia somam o atributo associado e o nível de treinamento. A IA narra o resultado do motor, mas não escolhe nem altera a rolagem.

## Criação por pontos — configuração padrão

- Orçamento inicial: **20 pontos**.
- Saldo final mínimo: **0**.
- Atributos: seis características, níveis de **0 a 5**, custo de **1 ponto por nível**.
- Limite de gasto em atributos: **18 pontos**.
- Perícias: catálogo inicial de doze perícias, níveis de **0 a 3**, custo de **1 ponto por nível**.
- Limite de gasto em perícias: **8 pontos**.
- Vantagens: três opções, custo de **2 pontos** cada, máximo de uma aquisição por opção.
- Limite de vantagens: **2 aquisições**.
- Desvantagens: duas opções, crédito de **2 pontos** cada, máximo de uma aquisição por opção.
- Limite de desvantagens: **2 aquisições**.
- Créditos obtidos por desvantagens: máximo de **4 pontos**.

O saldo é `20 + créditos de desvantagens - custos de atributos - custos de perícias - custos de vantagens`. O backend recalcula todos os valores e rejeita saldo negativo, opção desabilitada, limite inválido ou requisito incompatível.

## Atributos

| Atributo | Uso direto em testes |
| --- | --- |
| Força | Potência física, esforço e impacto |
| Agilidade | Coordenação, equilíbrio e rapidez |
| Vigor | Resistência, saúde e persistência |
| Intelecto | Raciocínio, memória e conhecimento |
| Percepção | Atenção, sentidos e leitura do ambiente |
| Presença | Comunicação, empatia e influência |

O nível do atributo é somado diretamente ao resultado. Os limites e custos podem ser alterados para uma nova versão da campanha.

## Perícias

Atletismo (Força), Acrobacia (Agilidade), Furtividade (Agilidade), Resistência (Vigor), Investigação (Intelecto), Ofício (Intelecto), Medicina (Intelecto), Observação (Percepção), Sobrevivência (Percepção), Intuição (Percepção), Persuasão (Presença) e Expressão (Presença).

Perícias podem ser agrupadas em categorias na interface. O nível adquirido soma ao atributo relacionado no teste. Cada entrada pode ser desabilitada ou editada pelo proprietário antes de publicar uma nova versão da configuração da campanha.

## Vantagens e desvantagens

As opções padrão têm efeitos mecânicos reconhecidos pelo motor:

- Reflexos rápidos: +1 em testes de Agilidade.
- Olhar atento: +1 em testes de Percepção.
- Vivência do campo: +1 em testes de Sobrevivência.
- Constituição frágil: -1 em testes de Vigor; concede 2 pontos.
- Jeito reservado: -1 em testes de Presença; concede 2 pontos.

Efeitos personalizados só podem usar o formato estruturado `check_modifier`, limitado a atributo ou perícia existente e modificadores inteiros de -5 a +5. Não há execução de código de campanha.

## Equipamentos e inventário

O proprietário autoriza itens no catálogo da campanha. Durante a preparação, cada jogador seleciona apenas os itens autorizados e dentro das quantidades definidas. Peso, valor, capacidade e efeitos de equipamentos não são presumidos: só são usados quando informados no catálogo. Cada item inicial gera um evento de inventário. A IA não pode criar nem registrar itens.

## Progressão e versões

Esta versão não estabelece uma tabela automática de progressão de nível. O mestre pode criar uma nova versão das regras da campanha. Personagens existentes mantêm o identificador da versão usada na criação e não são recalculados.
