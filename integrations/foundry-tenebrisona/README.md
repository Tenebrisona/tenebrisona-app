# Tenebrisona para Foundry VTT

Manda ao Tenebrisona o que acontece na mesa: perdas e ganhos de Sanidade, começo e fim de combate e rolagens forçadas. Funciona com o sistema `CoC7`. Na volta, traz só os sons privados de cada jogador: nada que você faça no Tenebrisona, nem desfazer, muda as fichas do Foundry.

## Instalar

1. No Tenebrisona, abra as configurações, ligue a ponte do VTT e copie o token.
2. Grave o módulo pelo botão do Tenebrisona na pasta `Data/modules` do Foundry e reinicie o Foundry.
3. No mundo, ative o módulo **Tenebrisona**. Em *Configurar ajustes*, cole o token e marque **Ligar ao Tenebrisona**.

Já tinha uma versão anterior? Grave de novo por cima e reinicie o Foundry: a 1.1 usa o socket do módulo, que o servidor só abre ao iniciar.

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
- **Combate:** quando um combate começa e quando o último é apagado.
- **Rolagem forçada:** quando a carta de uma rolagem do CoC7 recebe a segunda rolagem, de uma pessoa só, combinada ou oposta. O resultado vai 2,5 s depois. Numa combinada sem a regra "todos" ou "qualquer um", com testes que terminaram diferente, o resultado fica com o Guardião.
- **Grupo:** ao conectar, os personagens de jogadores, para ligar cada um ao investigador de mesmo nome. Vão também a Sanidade, a perícia Cthulhu Mythos e o nome do jogador, para o botão **Importar elenco do VTT** do modo Preparo. Ninguém é criado sem esse clique.

Cada um tem um ajuste para desligar, menos o grupo.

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
await t.endBout('Harvey Walters')
await t.startPush(); await t.endPush('fail')   // 'success', 'fail' ou nada
await t.setMythosLevel(2)                   // de 1 a 3
await t.setVacuum(true)
await t.playScene('Porão')                  // nome ou número da cena
await t.stopAll()
await t.chase.start()                      // perseguição: veja abaixo
t.state                                     // a sessão, ou null
```

Cada chamada devolve uma promessa, que falha com o motivo se o Tenebrisona não aceitar. `t.send({ type: … })` envia qualquer evento. A cada mudança, roda o hook `tenebrisona.state`.

### Perseguição

O Foundry não avisa quando uma perseguição começa, então ela só vai por macro. Este exemplo começa uma fuga de carro, com quem caça a três locais de distância:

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

Com o token no cabeçalho, de qualquer linguagem:

```sh
curl http://127.0.0.1:6768/api/v1/event -H "Authorization: Bearer SEU_TOKEN" -H "Content-Type: application/json" -d '{"type":"sanity.loss","characterName":"Harvey Walters","points":3}'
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
- As cartas combinadas, opostas e as do CoC7 7 também vêm do código do sistema (7.20, 7.24 e 9.2), sem um mundo de verdade. Se uma falhar, use `startPush` e `endPush`.
- Os sons privados foram testados com o módulo de verdade em três navegadores, mas numa mesa simulada, sem o servidor do Foundry. Do Foundry 13 em diante, cada som vai só para o destinatário. No 11 e no 12, se o servidor ignorar a lista de destinatários, o pacote chega aos outros jogadores sem título, e eles não o ouvem.
- A permissão do Chrome e o bloqueio do Safari vêm da documentação, e não de um teste.
