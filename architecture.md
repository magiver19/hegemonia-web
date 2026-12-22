# Arquitetura do ajuste

## Direção visual

O projeto já usa uma estética **cartographic slate & brass**, com superfícies azul-ardósia, contornos finos, dourado de interface e tipografia tabular para números. O ajuste reutiliza esse sistema para não criar um módulo visual desconectado.

- **Movimento visual:** painel de comando cartográfico com leitura de central de operações.
- **Princípios:** informação densa, hierarquia clara, feedback sem bloquear o mapa e contraste semântico para ganhos/perdas.
- **Paleta:** dourado para comando e foco, verde para entrada/benefício, vermelho para custo/penalidade, azul-ardósia para superfícies.
- **Layout:** HUD flutuante sobre o mapa e painel de inspeção existente para o detalhe completo.
- **Assinaturas:** badge de missões recolhível, barra de progresso e balão financeiro ancorado ao topbar.
- **Interação:** clique e hover no tesouro; mostrar/ocultar no rastreador; clique em missão navega pelo roteador interno.
- **Animação:** usar apenas as transições já presentes e respeitar `prefers-reduced-motion`.
- **Tipografia:** manter `system-ui` para UI, Georgia para títulos e fonte monoespaçada para valores.

## Estrutura técnica

- `index.html`: pontos de montagem do trigger financeiro e do HUD de missões.
- `src/main.js`: estado efêmero do rastreador, balão financeiro, atualização do topbar e navegação para o painel de missão.
- `src/ui/panels.js`: renderização do detalhe completo e da lista de missões na Diplomacia.
- `src/styles/main.css`: estilos do trigger, HUD e painel de missão.
- `src/engine/economy-sim.js`: não será alterado; a UI lê os campos econômicos já persistidos no estado.
