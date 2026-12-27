# 0002. Game state as an explicit state machine

**English** · [Português (Brasil)](0002-fsm-game-state.pt-BR.md)

**Status:** accepted and implemented

## Context

Before this decision, the Sanity thresholds were duplicated in two stores, and the Mythos level lived both in the store and in the `MythosScheduler`, which could disagree.

## Decision

- The rules live in `src/state/` as pure TypeScript functions: `(state, event) => state`. No FSM library.
- Zustand keeps the state and hands it to React. Components send events and never compare Sanity values.
- The audio subscribes to the transitions. The FSM imports nothing from `src/audio/`.
- Dice (1D10) enter as a parameter of the event, so that tests are deterministic.
- Persistence stays in `better-sqlite3`, in the main process.

## Consequences

The rules of the game can be tested with Vitest, without Electron or audio. A VTT integration only has to send the same events.
