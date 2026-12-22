# Requisitos do ajuste

## Dinheiro no topbar

- A área do tesouro no topbar deve ser interativa por clique e por passagem do mouse.
- O detalhamento deve mostrar o tesouro atual, receita mensal, despesa mensal, saldo líquido e variação diária.
- O detalhamento deve separar fatores reais que aumentam a entrada de dinheiro e fatores reais que reduzem o rendimento/saldo, usando os valores já calculados pela simulação.
- Não alterar as fórmulas da simulação econômica para implementar apenas a visualização.

## Rastreador de missões

- Exibir na tela um rastreador visual de missões em estilo HUD/MMORPG.
- O rastreador deve listar as missões diplomáticas do jogador que estão em andamento e as missões concluídas durante a sessão.
- O usuário deve conseguir mostrar e ocultar o rastreador; quando oculto, o badge resumido continua disponível para reabrir.
- Clicar em uma missão deve abrir o painel completo de missão, com alvo, objetivo, custos, duração, progresso/status e efeitos definidos pelo sistema diplomático.
- O cancelamento de uma missão deve continuar usando a ação já existente.

## Compatibilidade

- Preservar React/Vite, IndexedDB, Web Workers, mapa e navegação existentes.
- Manter o preview executável na porta configurada do projeto.
