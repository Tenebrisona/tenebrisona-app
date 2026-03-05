# 0001. Um único AudioEngine com quatro barramentos

**Status:** aceito, implementação parcial

## Contexto

Ducking, sanidade, Mythos Meter e voz agem sobre os mesmos sons. Com contextos de áudio separados, eles não conseguem se coordenar.

## Decisão

- `src/audio/AudioEngine.ts` é o único lugar que cria um `AudioContext`. Se o Tone.js for usado, ele recebe esse contexto por `Tone.setContext`.
- O áudio local passa por `ambientBus`, `sfxBus`, `voiceBus` ou `madnessBus`, e daí para `masterOutput`.
- Cada efeito controla um `GainNode` próprio, em série no barramento. Nenhum efeito escreve no ganho de outro.

## Consequências

A terceira regra ainda não é cumprida: `DuckingController`, `MythosScheduler` e `SanityDistortion` escrevem no mesmo `ambientBus.gain`, e um desfaz o outro. Corrigir isso faz parte do passo 1 do roadmap.
