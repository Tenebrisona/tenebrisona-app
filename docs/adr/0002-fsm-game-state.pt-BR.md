# 0002. Estado de jogo como máquina de estados explícita

[English](0002-fsm-game-state.md) · **Português (Brasil)**

**Status:** aceito e implementado

## Contexto

Antes desta decisão, os limiares de sanidade estavam duplicados em dois stores, e o nível do Mythos existe no store e no `MythosScheduler`, que podem divergir.

## Decisão

- As regras ficam em `src/state/` como funções puras em TypeScript: `(estado, evento) => estado`. Sem biblioteca de FSM.
- O Zustand guarda o estado e o entrega ao React. Componentes enviam eventos e não comparam valores de sanidade.
- O áudio assina as transições. A FSM não importa nada de `src/audio/`.
- Sorteios (1D10) entram como parâmetro do evento, para os testes serem determinísticos.
- A persistência continua no `better-sqlite3`, no processo principal.

## Consequências

As regras do jogo podem ser testadas com Vitest, sem Electron nem áudio. Uma integração futura com VTT só precisa enviar os mesmos eventos.
