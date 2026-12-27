---
paths:
  - "src/state/**"
  - "src/features/sanity/**"
  - "src/features/mythos-meter/**"
  - "src/features/madness/**"
---

# Estado do jogo

- Regras são funções puras `(estado, evento) => estado`, sem React, áudio ou IPC (ADR 0002).
- Sorteios entram como dado do evento. Não chame `Math.random` dentro de uma transição.
- Cada limiar existe em um só lugar. Teste o valor exato: 50, 20 e 10 ficam **fora** da faixa pior (`< 50`, `< 20`, `< 10`).
- Sanidade é em pontos, por investigador. Guarde também o valor do início do dia de jogo.
- Temporária: 5 ou mais pontos de uma única fonte e INT **bem-sucedido**. Indefinida: um quinto ou mais da Sanidade atual em um dia.
- Os surtos seguem a Tabela VII em `docs/product/cthulhu-mechanics.pt-BR.md`.
- Toda transição nova vem com teste.
