# 0001. Um único AudioEngine com quatro barramentos

**Status:** aceito e implementado

## Contexto

Ducking, sanidade, Mythos Meter e voz agem sobre os mesmos sons. Com contextos de áudio separados, eles não conseguem se coordenar.

## Decisão

- `src/audio/AudioEngine.ts` é o único lugar que cria um `AudioContext`. Se o Tone.js for usado, ele recebe esse contexto por `Tone.setContext`.
- O áudio local passa por `ambientBus`, `sfxBus`, `voiceBus` ou `madnessBus`, e daí para `masterOutput`.
- Cada efeito controla um `GainNode` próprio, em série no barramento. Nenhum efeito escreve no ganho de outro.

## Consequências

- Um efeito entra no barramento com `AudioEngine.insertEffect`, que troca a rota direta até o `masterOutput` pela rota em série.
- Música e ambiente tocam por elemento de mídia, com leitura parcial do arquivo: uma faixa de uma hora decodificada ocuparia mais de 1 GB. Efeitos e falas são decodificados em memória, para disparar sem atraso.
- Um loop com corte é a exceção: se o arquivo tem até 10 minutos, ele é decodificado e só o trecho fica em memória, para recomeçar na amostra exata. Os outros loops usam dois elementos de mídia que se alternam: o próximo começa antes, espera em um AudioWorklet (`loop-splicer.worklet.ts`) e entra na amostra exata. Os elementos são reaproveitados, porque o Chromium não libera o nó de áudio deles.
- Em MP3 e AAC puro (`.aac`) não há índice de tempo: o elemento de mídia adivinha a posição pela taxa de bits e erra de milissegundos a minutos. Quando um arquivo desses tem mais de 10 minutos e um corte (ou começa no meio), a sessão usa o mesmo leitor do editor (`src/audio/peaks/`): um worker percorre o arquivo, decodifica em pedaços de 0,5 s e mantém até 10 s à frente. Começa na amostra exata, mas o início espera a leitura do arquivo: cerca de 0,2 s para 10 minutos e 1 s para 3 horas. A emenda segue a mesma regra do `LoopSplicer` (`joint.ts`).
- A onda de um MP3 é medida em trechos de 15 s, decodificados em paralelo por um `OfflineAudioContext`. Ele só decodifica; nenhum som sai por ele.
- Os arquivos chegam ao renderer por `tenebris-asset://asset/<id>`. O processo principal só serve arquivos cadastrados no banco, e o caminho nunca faz parte do endereço.
