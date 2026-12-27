# Tenebrisona para Foundry VTT

[English](README.md) · **Português (Brasil)**

Manda ao Tenebrisona o que acontece na mesa: Sanidade, surtos, Mythos de Cthulhu, combate, perseguições e rolagens forçadas. Um mapa pode tocar uma Cena, e o Guardião tem um painel e botões nos Journals. Funciona com o sistema `CoC7`, no Foundry 12 ou mais novo; o CoC7 9.2 exige o 13. Na volta, traz o estado da sessão para o Guardião e os sons privados de cada jogador: nada que você faça no Tenebrisona, nem desfazer, muda as fichas do Foundry.

## Instalar

1. No Tenebrisona, abra as configurações, ligue a ponte do VTT e copie o token.
2. Grave o módulo pelo botão do Tenebrisona na pasta `Data/modules` do Foundry e reinicie o Foundry. Se o Foundry usa a pasta padrão, a janela já abre nela.
3. No mundo, ative o módulo **Tenebrisona**. Em *Configurar ajustes*, cole o token e marque **Ligar ao Tenebrisona**.

Já tinha uma versão anterior? Grave de novo por cima e reinicie o Foundry. O Tenebrisona avisa, nas configurações, quando o módulo conectado é mais antigo que o dele.

O token fica só no seu navegador. Só envia o Guardião ativo do Foundry (`game.users.activeGM`), e o navegador dele precisa estar no mesmo computador do Tenebrisona.

### O endereço do Foundry importa

A ponte só atende em `127.0.0.1`, e o navegador decide quem pode chegar lá:

| Como você abre o Foundry | Funciona? |
|---|---|
| No app do Foundry, ou em `http://localhost:30000` | Sim. É o jeito recomendado. |
| `https://…` (The Forge, servidor próprio) | Chrome e Edge pedem permissão para acessar apps deste dispositivo: aceite. O Safari não abre `ws://127.0.0.1` numa página https. |
| `http://192.168.…:30000` | O Chrome atual nega sem perguntar, porque a página não é segura. Use `localhost` no computador do Guardião. |

## O que ele envia sozinho

- **Sanidade:** a diferença de `system.attribs.san.value` dos personagens de jogadores. Corrigir a ficha à mão também conta como perda ou ganho. Tokens sem vínculo com a ficha não contam.
- **Mythos de Cthulhu:** quando a perícia muda na ficha. Os pontos que o novo máximo (99 menos Mythos) tira não contam como perda.
- **Carta de Sanidade do CoC7 9:** a rolagem de INT, o surto (tipo e rodadas, lidos da tabela do sistema em português ou inglês) e o fim dele. Se a tabela trouxer um surto que o Tenebrisona não conhece, ele sorteia o tipo. Um surto resumido começa e termina na hora.
- **Condições da ficha:** morte e volta, fim da insanidade temporária e da indefinida, e fim do dia, quando as perdas do dia voltam a zero. Tudo isso segue o ajuste da Sanidade.
- **Perseguição do CoC7 9:** começo, distância (a menor entre quem caça e a presa, de 1 a 5), obstáculos e fim. Termina em "capturados" se alguém foi alcançado, em "escaparam" se a presa estava no último local com *incluir quem escapou* ligado, e sem desfecho nos outros casos. Uma perseguição que já estava em curso quando você conecta é acompanhada, mas não começa sozinha. O Tenebrisona também tem um ajuste para ignorar o rastreador; as macros valem sempre.
- **Pausa (desligada de início):** pausar o Foundry para o relógio da sessão. O som continua.
- **Combate:** quando um combate começa e quando o último é apagado.
- **Rolagem forçada:** quando a carta de uma rolagem do CoC7 recebe a segunda rolagem, de uma pessoa só, combinada ou oposta. O resultado vai 2,5 s depois; com o Dice So Nice, quando os dados daquela carta param, em até 8,5 s. Numa combinada sem a regra "todos" ou "qualquer um", com testes que terminaram diferente, o resultado fica com o Guardião.
- **Grupo:** ao conectar, os personagens de jogadores, para ligar cada um ao investigador de mesmo nome. Vão também a Sanidade, a perícia Cthulhu Mythos, se está morto e o nome do jogador, para o botão **Importar elenco do VTT** do modo Preparo. Ninguém é criado sem esse clique.

Cada um tem um ajuste para desligar, menos o grupo.

## Mapas

Nas configurações de um mapa, só o Guardião vê três campos: a **Cena** do Tenebrisona, o **nível do Mythos** e se a **playlist do Foundry** deve parar. Valem quando o mapa é *ativado*, e não quando é só visto. A playlist só para se houver uma Cena ou um nível escolhido e uma sessão aberta.

## Botões nos Journals e no chat

Escreva no texto, com ou sem o rótulo entre chaves:

| Texto | O que faz |
|---|---|
| `@Tenebrisona[scene:O Porão]{Descer}` | Toca a Cena. |
| `@Tenebrisona[mythos:2]` | Nível do Mythos, de 1 a 3. |
| `@Tenebrisona[vacuum:on]` ou `off` | Vácuo. |
| `@Tenebrisona[chase:foot:3]` | Começa a perseguição: `foot`, `vehicle`, `underground` ou `cosmic`, e a distância, que é opcional. |
| `@Tenebrisona[chase:end]` | Encerra sem desfecho. Com `chase:end:escaped` ou `chase:end:caught`, com ele. |
| `@Tenebrisona[stop]` | Para tudo. |

Os jogadores não veem o botão, mas quem pode editar a página lê o texto original. No chat, só funciona o que um Guardião escreveu. Numa página que um jogador edita, confira a ação ao passar o mouse: o rótulo é o que ele quiser.

## Painel do Guardião

Nos controles de tokens, o botão com as máscaras abre o painel: Sanidade do grupo, nível, Vácuo, perseguição, Cenas e "Parar tudo". Por macro, `game.tenebrisona.openPanel()`. Ele funciona no navegador que está ligado ao Tenebrisona.

## Sons que só um jogador ouve

Um surto com áudio privado e o botão **Sussurrar** do Tenebrisona tocam no navegador de quem é dono do personagem (permissão *Dono* no ator), e nunca no dos Guardiões. Se o investigador tiver um celular conectado nos Fones da Mesa, o som vai para o celular.

- Cada jogador precisa clicar uma vez na página do Foundry depois de abri-la: antes disso, o navegador não toca nada, e o Tenebrisona não o conta como ouvinte.
- O volume fica em *Configurar ajustes*, em **Volume dos sussurros**. Peça fones de ouvido.
- Se ninguém ouvir um surto privado, ele toca na mesa. Um sussurro manual não toca na mesa.
- Arquivos de até 8 MB. O app espera pelo som conforme o tamanho dele: de 6 s até 38 s para o maior.
- Os navegadores da mesa confiam uns nos outros: um jogador que escreva código no console pode se passar por outra pessoa, e fazer um colega ouvir um som ou deixar de ouvir. Ele não consegue ouvir o que é de outro.

## Macros

```js
const t = game.tenebrisona
await t.loseSanity(token.actor, 5)          // ator, uuid do ator ou nome do personagem
await t.gainSanity('Harvey Walters', 2)
await t.intCheck('Harvey Walters', true)    // passou no teste de INT
await t.bout('Harvey Walters', { kind: 'paranoia', rounds: 4 })   // ou sem os dois: o app sorteia
                                            // vale em qualquer fase, até em quem estava são; não em quem já perdeu toda a Sanidade
await t.endBout('Harvey Walters')
await t.startPush(); await t.endPush('fail')   // 'success', 'fail' ou nada
await t.setMythosLevel(2)                   // de 1 a 3
await t.setVacuum(true)
await t.playScene('Porão')                  // nome ou número da cena
await t.stopAll()
await t.setPaused(true)                     // o relógio da sessão, não o som
t.openPanel()
await t.chase.start()                      // perseguição: veja abaixo
t.state                                     // a sessão, ou null
```

Cada chamada devolve uma promessa, que falha com o motivo se o Tenebrisona não aceitar. `t.send({ type: … })` envia qualquer evento. A cada mudança, roda o hook `tenebrisona.state`.

### Perseguição

O rastreador do CoC7 9 vai sozinho. Sem ele, use macros. Este exemplo começa uma fuga de carro, com quem caça a três locais de distância:

```js
const { chase } = game.tenebrisona
await chase.start({ role: 'flee', style: 'vehicle', distance: 3 })
```

| Chamada | O que faz |
|---|---|
| `chase.start({ role, style, distance })` | Começa. `role`: `'flee'` (os investigadores fogem) ou `'pursue'` (perseguem). `style`: `'foot'`, `'vehicle'`, `'underground'` ou `'cosmic'`. `distance`: de 1 (ao alcance) a 5. O que faltar fica como está no Tenebrisona. |
| `chase.setDistance(2)` | Põe a distância em um valor de 1 a 5. |
| `chase.moveDistance(-1)` | Aproxima (`-1`) ou afasta (`1`) um local. |
| `chase.obstacle('failed', { movesDistance: true })` | Obstáculo: `'failed'` ou `'cleared'`. Com `movesDistance`, os investigadores também perdem ou ganham um local; sem ele, vale o ajuste do Tenebrisona. |
| `chase.end('escaped')` | Termina: `'escaped'` (a presa escapou), `'caught'` (foi alcançada) ou `'aborted'` (cancelada). |

O andamento fica em `game.tenebrisona.state.chase`: `isActive`, `role`, `style`, `distance` e `round`. Para outros programas, os eventos são `chase.start`, `chase.distance` (com `delta` ou `distance`, nunca os dois), `chase.obstacle` e `chase.end`, com os mesmos campos.

## Outros programas

De qualquer linguagem, mande o token no cabeçalho `Authorization`, como `Bearer` seguido dele. No PowerShell:

```powershell
$token = Read-Host 'Token'
$event = @{ type = 'sanity.loss'; characterName = 'Harvey Walters'; points = 3 } | ConvertTo-Json
Invoke-RestMethod http://127.0.0.1:6768/api/v1/event -Method Post -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body $event
```

`202` é aceito, `409` quer dizer que não há sessão aberta, e `GET /api/v1/status` devolve o estado. Até 30 eventos por segundo e 16 KB cada um. Cinco tokens errados em um minuto bloqueiam, por um minuto, a página ou o programa que errou.

### Roll20

O Roll20 não tem API para isso nos planos gratuitos, e a API dos pagos roda no servidor deles, que não alcança o seu computador. A ligação só pode sair do navegador do Guardião, por um userscript (Tampermonkey, por exemplo). Este exemplo **não foi testado**, e lê a página do Roll20, que pode mudar:

```js
// ==UserScript==
// @name   Tenebrisona no Roll20
// @match  https://app.roll20.net/editor/*
// @grant  none
// ==/UserScript==
// Quem fala no chat ouve o que o script envia: escreva "!san Harvey Walters 3".
const token = 'SEU_TOKEN'
const isOld = new WeakSet(document.querySelectorAll('#textchat .message'))
new MutationObserver(() => {
  for (const message of document.querySelectorAll('#textchat .message')) {
    if (isOld.has(message)) continue
    isOld.add(message)
    const match = /!san (.+) (\d+)\s*$/.exec(message.textContent)
    if (!match) continue
    fetch('http://127.0.0.1:6768/api/v1/event', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'sanity.loss', characterName: match[1].trim(), points: Number(match[2]) })
    }).catch(console.error)
  }
}).observe(document.body, { childList: true, subtree: true })
```

Qualquer jogador que escreva isso no chat dispara o evento, e o token fica legível para os scripts da página do Roll20. Se isso incomodar, gere um token novo no fim da sessão.

## O que não foi verificado

- O módulo não rodou dentro de um Foundry de verdade. A leitura da ficha e da carta de rolagem vem do código do sistema CoC7 9.2; nas versões 7.24 a ficha guarda a Sanidade no mesmo lugar.
- A carta de Sanidade, a de obstáculo, o item de perseguição e as condições seguem o código do CoC7 9.2. O painel, os botões e os campos do mapa foram testados numa página simulada, e não na interface do Foundry 13 ou 14.
- O CoC7 9.2 não oferece forçar a rolagem na carta de obstáculo de perseguição. O módulo já a entende, se uma versão futura oferecer.
- As cartas combinadas, opostas e as do CoC7 7 também vêm do código do sistema (7.20, 7.24 e 9.2), sem um mundo de verdade. Se uma falhar, use `startPush` e `endPush`.
- Os sons privados foram testados com o módulo de verdade em três navegadores, mas numa mesa simulada, sem o servidor do Foundry. Do Foundry 13 em diante, cada som vai só para o destinatário. No 12, se o servidor ignorar a lista de destinatários, o pacote chega aos outros jogadores sem título, e eles não o ouvem.
- A permissão do Chrome e o bloqueio do Safari vêm da documentação, e não de um teste.
