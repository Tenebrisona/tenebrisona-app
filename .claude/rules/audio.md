---
paths:
  - "src/audio/**"
  - "src/features/soundboard/**"
  - "src/features/voice-modulator/**"
---

# Áudio

- Use `AudioEngine.ctx`. Não crie outro `AudioContext`; se usar Tone.js, passe o contexto com `Tone.setContext`.
- Cada efeito controla um `GainNode` próprio, em série. Não escreva no ganho de um barramento que outro efeito também usa.
- Um efeito de inserção substitui o caminho limpo. Desconecte a rota antiga antes de ligar a nova.
- Mude parâmetros com rampas. Antes de uma nova rampa, use `cancelScheduledValues` e `setValueAtTime` com o valor atual.
- Ducking tem descida, sustentação e subida. Sem `setValueAtTime` no fim da sustentação, a subida começa cedo demais.
- Agende sons pelo `ctx.currentTime`. `setTimeout` e `setInterval` não servem para tempo musical.
- `BiquadFilter.detune` desloca o corte do filtro, não a afinação do som.
- Desconecte nós no `onended`. Encerre osciladores, timers e faixas do microfone ao sair da tela.
