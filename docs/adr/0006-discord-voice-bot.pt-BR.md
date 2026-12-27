# 0006. O som do app entra no Discord por um bot do Guardião

[English](0006-discord-voice-bot.md) · **Português (Brasil)**

**Status:** aceito e implementado; falta conferir com um servidor real do Discord

## Contexto

Quem joga por chamada só ouvia a trilha por um cabo virtual, que o Discord trata como microfone: mono, com o filtro de ruído e o ganho automático por cima da música. Um bot envia o próprio som, em estéreo e sem filtro.

Desde março de 2026, [o Discord só aceita na voz quem fala a criptografia de ponta a ponta](https://support.discord.com/hc/en-us/articles/38749827197591-A-V-E2EE-Enforcement-for-Non-Stage-Voice-Calls) (DAVE), menos nos palcos; sem ela, a conexão cai com o código 4017. E o projeto não compila nada na instalação (`ignore-scripts`, sem Visual Studio).

## Decisão

- **O bot é do Guardião.** Cada um cria o seu no Portal do Desenvolvedor. Não há servidor nosso, nem um token que sirva a todos.
- **Toda a conversa com o Discord fica no processo principal** (`electron/services/discord/`): Gateway, voz e a foto do bot. A CSP da página não mudou.
- **O token só entra.** É cifrado com `safeStorage` (`secret-setting.ts`, o mesmo das chaves de capa), e a página recebe só `hasToken`. Erros de rede viram um código, para nenhuma mensagem levar o token ou um endereço ao log.
- **O navegador codifica.** O `AudioEngine` soma os quatro barramentos num ramo próprio (`setBroadcast`), um AudioWorklet junta blocos de 20 ms e o `AudioEncoder` do Chromium faz Opus estéreo de 128 kbps. O principal só repassa os pacotes. O worklet, os nós e o codificador existem apenas enquanto o bot está num canal.
- **Bibliotecas sem compilação:** `@discordjs/voice` com AES-256-GCM do próprio Node e DAVE por `@snazzah/davey`, que traz um binário N-API pronto para cada sistema. `@discordjs/ws` e `@discordjs/rest` no lugar do `discord.js` inteiro. As únicas intents são `Guilds` e `GuildVoiceStates`, nenhuma privilegiada.
- **Só o áudio local é captado.** O Spotify não passa pelo `AudioContext` (ADR 0003) e não chega à chamada.

## Consequências

- Uma fila de 80 ms cobre os atrasos entre os processos, e nunca passa de 240 ms: o que chega tarde é descartado, para a chamada não se afastar da mesa.
- O `createAudioResource` procura o `ffmpeg` no computador e trava o app por um instante. O recurso é montado direto, porque os pacotes já estão prontos.
- O `@discordjs/ws` 2.0.4 não consegue destruir uma conexão que espera para tentar de novo: um bot desligado durante uma queda voltaria sozinho. `discord-gateway.ts` corta a tentativa seguinte.
- O instalador feito no Docker roda em Linux, e o npm só instala o binário do sistema em que roda. `Dockerfile.dist-win` busca também o do Windows; sem ele, o Discord recusaria o bot.
- Ao fechar, o app espera até 1,5 s para o bot se despedir (`will-quit`). Se o processo for morto à força, o bot some sozinho em cerca de um minuto.
- Os testes usam um Discord falso neste computador (`e2e/fake-discord.mjs`), que não fala DAVE. `TENEBRISONA_DISCORD_API` aponta para ele e só aceita `http://127.0.0.1`.

## Alternativas

- **`discord.js` inteiro:** traz cache e comandos que ninguém usaria.
- **`@discordjs/opus` ou `sodium-native`:** compilam na instalação.
- **Codificar no processo principal:** exigiria mandar PCM, dez vezes mais dados, e um codificador nativo.
