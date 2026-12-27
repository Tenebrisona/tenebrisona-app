# 0001. Um único AudioEngine com quatro barramentos

[English](0001-audio-engine-singleton.md) · **Português (Brasil)**

**Status:** aceito e implementado

## Contexto

Ducking, sanidade, Mythos Meter e voz agem sobre os mesmos sons. Com contextos de áudio separados, eles não conseguem se coordenar.

## Decisão

- `src/audio/AudioEngine.ts` é o único lugar que cria um `AudioContext`. Se o Tone.js for usado, ele recebe esse contexto por `Tone.setContext`.
- O áudio local passa por `ambientBus`, `sfxBus`, `voiceBus` ou `madnessBus`, e daí para `masterOutput`.
- Cada efeito controla um `GainNode` próprio, em série no barramento. Nenhum efeito escreve no ganho de outro.
- As duas saídas (mesa e fone do Guardião) nascem do mesmo contexto. A mesa é o destino dele, movido por `ctx.setSinkId`. O fone é um segundo ramo, a partir do fim de cada barramento, com volume e limitador próprios, até um `<audio>` com o seu `setSinkId`. Um segundo `AudioContext` teria outro relógio, e os dois se afastariam com o tempo.
- O microfone ao vivo entra por `liveVoiceInput`, fora do `voiceBus`, e só chega ao fone se o Guardião pedir: ouvir a própria voz atrasada atrapalha falar. As falas gravadas continuam no `voiceBus`.

## Consequências

- Um efeito entra no barramento com `AudioEngine.insertEffect`, que troca a rota direta até o `masterOutput` pela rota em série.
- Música e ambiente tocam por elemento de mídia, com leitura parcial do arquivo: uma faixa de uma hora decodificada ocuparia mais de 1 GB. Efeitos e falas são decodificados em memória, para disparar sem atraso.
- Um loop com corte é a exceção: se o arquivo tem até 10 minutos, ele é decodificado e só o trecho fica em memória, para recomeçar na amostra exata. Os outros loops usam dois elementos de mídia que se alternam: o próximo começa antes, espera em um AudioWorklet (`loop-splicer.worklet.ts`) e entra na amostra exata. Com introdução marcada (`intro_end_ms`), a primeira passagem toca desde o começo do corte e as seguintes voltam ao fim da introdução, nos dois caminhos. Os elementos são reaproveitados, porque o Chromium não libera o nó de áudio deles.
- Em MP3 e AAC puro (`.aac`) não há índice de tempo: o elemento de mídia adivinha a posição pela taxa de bits e erra de milissegundos a minutos. A prévia do editor e, nos arquivos com corte, a sessão leem esses arquivos por conta própria (`src/audio/peaks/`), na amostra exata.
- A música do menu (`MenuMusic.ts`) liga-se direto ao `masterOutput`, fora dos barramentos: nenhum efeito da sessão a muda, e ela nunca toca com uma investigação aberta.
- O volume percebido (LUFS, BS.1770) é medido pelo mesmo leitor da onda, em um worker, sem segurar a página. O resultado só vira volume: o arquivo não muda. Acima de 10 minutos, medem-se 20 trechos de 15 s.
- Sem um fone em outro aparelho, o ramo do fone não existe e não custa nada. Se um aparelho some, a mesa volta para o padrão do sistema e o fone fica mudo; a escolha não muda, e volta a valer quando ele reaparece.
- O volume geral é só da mesa. A música do menu, ligada direto ao `masterOutput`, não vai ao fone.
- A onda de um MP3 é medida em trechos de 15 s, decodificados em paralelo por um `OfflineAudioContext`. Ele só decodifica; nenhum som sai por ele.
- Os arquivos chegam ao renderer por `tenebris-asset://asset/<id>`. O processo principal só serve arquivos cadastrados no banco, e o caminho nunca faz parte do endereço.
