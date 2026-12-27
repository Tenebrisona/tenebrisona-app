# Documentação

[English](README.md) · **Português (Brasil)**

## Para quem joga

- [Guia de uso](guide/README.pt-BR.md): do primeiro som a uma sessão inteira, com imagens.
- [Módulo do Foundry VTT](../integrations/foundry-tenebrisona/README.pt-BR.md): instalação, botões em Diários e macros.
- [Acessibilidade](accessibility.pt-BR.md): o que o app faz, os limites conhecidos e como relatar um problema.
- [Mudanças](../CHANGELOG.pt-BR.md): o que há de novo em cada versão.

## Para quem desenvolve

- [Desenvolvimento](development.pt-BR.md): ambiente, comandos, dados locais e problemas comuns.
- [Como contribuir](../CONTRIBUTING.pt-BR.md) e [Código de Conduta](../CODE_OF_CONDUCT.pt-BR.md).
- [Status](status.pt-BR.md): o que funciona, o que está quebrado e o que vem depois.
- [DevOps](devops.pt-BR.md): CI, contêineres e release.
- [Tenebrisona Archivist](../integrations/discord-archivist/README.pt-BR.md): o bot do servidor da comunidade.
- [Segurança](../.github/SECURITY.pt-BR.md): como avisar de uma vulnerabilidade.
- [Sons base e música do menu](../resources/audio/README.pt-BR.md): arquivos que ficam fora do Git.

## Produto e design

- [Produto](../PRODUCT.pt-BR.md): para quem é o app, e os seus princípios.
- [Design](../DESIGN.pt-BR.md): cores, letras, componentes e a tela inicial.
- [Visão e roadmap](product/vision-and-roadmap.pt-BR.md)
- [Módulos principais](product/core-modules.pt-BR.md): os requisitos dos módulos 1.1 a 1.3.
- [Mecânicas de Call of Cthulhu](product/cthulhu-mechanics.pt-BR.md): módulos 2.1 a 2.6 e as regras do jogo.
- [Decisões de comportamento](product/app-decisions.pt-BR.md): por que o app faz o que faz.

## Decisões de arquitetura

| | Decisão |
|---|---|
| [0001](adr/0001-audio-engine-singleton.pt-BR.md) | Um AudioEngine com quatro barramentos |
| [0002](adr/0002-fsm-game-state.pt-BR.md) | Estado do jogo como máquina de estados explícita |
| [0003](adr/0003-spotify-and-local-audio.pt-BR.md) | Spotify e áudio local se alternam |
| [0004](adr/0004-docker-and-ci.pt-BR.md) | Docker só para testes e pacotes |
| [0005](adr/0005-local-network-services.pt-BR.md) | Ponte com o VTT e sala de sussurros |
| [0006](adr/0006-discord-voice-bot.pt-BR.md) | Um bot do Discord do Guardião |

## Como os documentos se organizam

- Todo documento tem duas versões: `X.md` em inglês e `X.pt-BR.md` em português. Mude as duas no mesmo commit.
- [archive/](archive) guarda os documentos originais, só em português. São história, não referência.
- As imagens dos guias saem de `node e2e/docs-screens.mjs pt-BR` (ou `en-US`), depois de `npm run transpile:electron`. Usam dados inventados.
