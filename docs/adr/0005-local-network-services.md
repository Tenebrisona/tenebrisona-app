# 0005. Ponte para VTT e sala de sussurros no processo principal

**Status:** aceito e implementado

## Contexto

O VTT precisa avisar o app do que acontece na mesa, e o celular de cada jogador precisa receber sons só dele. Os dois exigem um servidor, e um servidor é uma porta aberta no computador do Guardião.

## Decisão

- Dois servidores separados, sobre `node:http` e com um WebSocket (RFC 6455) próprio, sem dependência nova. Nascem desligados e só abrem quando o Guardião pede.
- **Ponte VTT** (`vtt-bridge.service.ts`): só em `127.0.0.1`, com token de 192 bits no cabeçalho ou na primeira mensagem, nunca na URL. O `Origin` precisa ser http ou https, mas não é uma lista fechada: o Foundry roda em qualquer endereço. Quem autentica é o token. Cinco erros bloqueiam a origem que errou, e não as outras.
- Os eventos passam por `vtt-event.ts` (schema) e chegam aos mesmos stores dos botões (`src/state/vtt-link.ts`). Por isso Ctrl+Z, linha do tempo, choques e surtos funcionam sem código próprio. Sem sessão na tela, a ponte recusa o evento.
- **Sala de sussurros** (`whisper-lan.service.ts`): escuta só no endereço de rede escolhido, com um link aleatório por investigador, que morre com a sala. A página só conhece o nome do personagem, e os sons chegam com códigos neutros. Um arquivo só sai por um ticket assinado, de uso único, ligado ao assento e ao som disparado naquele momento.
- O surto privado que o celular não confirma, ou que se perde no meio, toca na mesa na hora. O sussurro manual não: tocá-lo na mesa entregaria o segredo.

## Consequências

- A sala usa http simples: não há certificado para um endereço de casa. Quem escuta a rede Wi-Fi consegue ouvir os sussurros e copiar os links.
- Sem https, o celular não deixa a página manter a tela acesa. A página pede ao jogador que a deixe aberta.
- O choque da perda e a tensão antes do surto continuam na mesa, assim como a deformação da trilha. Só os golpes do surto são privados.
- No celular, um arquivo do surto toca com corte e volume, sem tom, filtro, pan nem fades.
