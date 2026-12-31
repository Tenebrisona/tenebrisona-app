# 0005. Ponte para VTT e sala de sussurros no processo principal

[English](0005-local-network-services.md) · **Português (Brasil)**

**Status:** aceito e implementado

## Contexto

O VTT precisa avisar o app do que acontece na mesa, e o celular de cada jogador precisa receber sons só dele. Os dois exigem um servidor, e um servidor é uma porta aberta no computador do Guardião.

## Decisão

- Dois servidores separados, sobre `node:http` e com um WebSocket (RFC 6455) próprio, sem dependência nova. Nascem desligados e só abrem quando o Guardião pede.
- **Ponte VTT** (`vtt-bridge.service.ts`): só em `127.0.0.1`, com token de 192 bits no cabeçalho ou na primeira mensagem, nunca na URL. O `Origin` precisa ser http ou https, mas não é uma lista fechada: o Foundry roda em qualquer endereço. Quem autentica é o token. Cinco erros bloqueiam a origem que errou, e não as outras.
- Os eventos passam por `vtt-event.ts` (schema) e chegam aos mesmos stores dos botões (`src/state/vtt-link.ts`). Por isso Ctrl+Z, linha do tempo, choques e surtos funcionam sem código próprio. Sem sessão na tela, a ponte recusa o evento.
- O grupo que o VTT envia só liga atores a investigadores que já existem. Quem falta fica em memória, e o Guardião decide em **Importar elenco do VTT** se cria, liga ou ignora cada um. Nada é criado sem esse clique.
- **Sala de sussurros** (`whisper-lan.service.ts`): escuta só no endereço de rede escolhido, com um link aleatório por investigador, que morre com a sala. O HTML da página só tem o nome do personagem, e os sons chegam com códigos neutros. Um arquivo só sai por um ticket assinado, de uso único, ligado ao assento e ao som disparado naquele momento.
- **Página do tomo** (`whisper-tome.ts`): a ficha do investigador chega pelo WebSocket, só no assento dele. O renderer a calcula com as regras prontas (`src/state/phone-link.ts`), e a página não conhece nenhuma. O que o jogador faz volta como um pedido (`whisper-protocol.ts` confere a forma), um por vez, e só vale depois que os stores o aceitam. Sem resposta em 5 s, o pedido é recusado.
- O surto privado que o celular não confirma, ou que se perde no meio, toca na mesa na hora. O sussurro manual não: tocá-lo na mesa entregaria o segredo.
- **Sussurros pelo VTT** (`vtt-whispers.ts`): quem joga pela internet não alcança o computador do Guardião. O app entrega o som ao módulo no navegador do Guardião, pela conexão que já existe, e o módulo o repassa pelo socket do Foundry só aos donos do ator que não são Guardiões. O módulo diz ao app quem pode ouvir: o jogador precisa ter tocado na página uma vez, porque nenhum navegador toca antes disso. Um celular na sala tem prioridade, e nunca tocam os dois. Um arquivo sai por `GET /api/v1/whisper/<ticket>`, com as mesmas checagens de `Host`, `Origin` e token, uma vez só e até 8 MB, e vai aos jogadores em pedaços de 240 KB.
- O tocador é o mesmo nos dois lugares (`whisper-player.ts`). A página do celular recebe o código dele, e o app o escreve em `scripts/player.mjs` quando exporta o módulo.

## Consequências

- A sala usa http simples: não há certificado para um endereço de casa. Quem escuta a rede Wi-Fi consegue ouvir os sussurros e copiar os links. Com um link, também consegue mudar a Sanidade daquele investigador e escrever ao Guardião; por isso cada mudança avisa, se desfaz e pode ser desligada.
- O celular toca com a tela apagada. A página mantém um `<audio>` de 10 s em loop com um tom de 20 Hz baixo demais para ouvir: silêncio puro não conta como mídia, e o sistema congela a página. No iPhone, pede a sessão de áudio `playback`, que o Safari exige para o Web Audio seguir em segundo plano desde o iOS 17.5 ([WebKit 261554](https://bugs.webkit.org/show_bug.cgi?id=261554)). Num iPhone mais antigo, o som para com a tela, e o assento fica sem fone.
- O servidor pergunta à própria página, a cada 2 s, se ela ainda roda. O ping do WebSocket não basta: o navegador responde por uma página congelada. Três perguntas sem resposta tiram o celular do assento, e o som vai para a mesa.
- Pausar na tela de bloqueio, tirar o fone ou receber uma ligação também tira o celular do assento, até o som voltar.

## Alternativas para a conexão

- **WebRTC**: cifrado e com pouca demora, mas o iPhone pode cortar um `MediaStream` com a tela apagada (relato em [MeditateIt](https://github.com/marcfs31/MeditateIt/pull/1)), que é o que se quer evitar.
- **Rádio por HTTP ou HLS**: o mais resistente com a tela apagada, mas com segundos de atraso, e um codificador a mais. Um susto não pode chegar atrasado.
- **App nativo**: o único com garantia em segundo plano, mas cada jogador teria de instalar algo.
- **https com certificado de verdade**: esconderia os sussurros de quem escuta o Wi-Fi, mas exige um domínio e internet na primeira conexão.

## Detalhes que ajudam

- O choque da perda e a tensão antes do surto continuam na mesa, assim como a deformação da trilha. Só os golpes do surto são privados.
- No celular e no Foundry, um arquivo toca com o mesmo corte, volume, tom, filtro, lado, fades, eco e chiado do app, e um golpe do app vai como arquivo. Se ele não puder ser lido, o aparelho toca o golpe que ele mesmo faz.
- No Foundry 13, cada som vai por [`User#query`](https://foundryvtt.com/api/classes/foundry.documents.User.html), só ao destinatário. Antes dele, o módulo pede o mesmo ao servidor pela opção `recipients` do socket, que não encontramos documentada. Se o servidor a ignorar, o pacote chega aos outros jogadores sem título nem nome do som, com o identificador do ator, e o módulo deles não o toca; um jogador que abra as ferramentas do navegador pode vê-lo.
- A ponte responde ao pedido de rede privada (`Access-Control-Allow-Private-Network`), mas o Chrome atual trocou essa regra pela permissão de rede local, que só existe em páginas seguras ([documentação](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)). Uma página em `http://192.168…` continua sem alcançar a ponte: use `http://localhost:30000`, o app do Foundry ou https. O módulo avisa quando é esse o caso.
