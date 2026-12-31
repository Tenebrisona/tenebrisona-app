# Celulares, Discord e Foundry

[English](online-table.md) · **Português (Brasil)**

[Índice do guia](README.pt-BR.md) · Antes: [Vozes e saídas](voices-and-outputs.pt-BR.md) · A seguir: [Atalhos e ajuda](shortcuts-and-help.pt-BR.md)

Três jeitos de chegar aos jogadores, e dá para usar todos juntos.

| Onde os jogadores estão | Use | O que eles ouvem |
|---|---|---|
| Na sua mesa, no mesmo Wi-Fi | [Fones da Mesa](#sussurrar-no-celular-de-um-jogador) | Sussurros e surtos em particular, no celular |
| Em uma chamada de voz | [Bot do Discord](#tocar-a-sessão-no-discord) | A trilha inteira, em estéreo |
| No Foundry VTT | [Módulo do Foundry](#ligar-o-foundry-vtt) | Sussurros e surtos em particular, no navegador |

> [!NOTE]
> Os três foram testados com celulares, Discord e Foundry simulados, e ainda precisam de uma mesa de verdade. Experimente antes da noite da sessão, e [conte para nós](https://github.com/Tenebrisona/tenebrisona-app/issues) o que aconteceu.

## Sussurrar no celular de um jogador

Só uma pessoa ouve os passos atrás dela. As outras veem a cara que ela faz. É o melhor efeito do app, e custa um QR code.

![Aba Investigadores com a sala dos fones aberta e os celulares conectados](../assets/screens/pt-BR/headphones.webp)

1. No Preparo, na aba **Investigadores**, aperte **Abrir Fones da Mesa**. Se o Firewall do Windows perguntar, permita redes privadas.
2. No cartão do investigador, abra **QR e link**. O jogador lê o código com a câmera, põe o fone e toca em **Abrir o tomo**: a capa se abre na página do investigador dele.
3. Aperte **Testar fone**. O jogador deve ouvir.
4. Use **Sussurrar** para mandar um som, no Preparo ou no Ao Vivo. Os favoritos ficam à mão, e **Escolher outro som** busca em todos os seus efeitos e vozes. Os surtos também podem tocar só no celular: **Configurações > Mesa Conectada > Fones da Mesa (LAN)** diz como cada investigador começa.

Com a sessão aberta, a página do tomo também serve para:

- **Ver a própria mente:** a Sanidade em um mostrador de 99 traços, o limite que o Mythos já tomou, a insanidade e o surto do momento. Quanto menos Sanidade, mais a página se estraga.
- **Sentir o surto:** durante um surto, a página muda de um jeito diferente para cada um dos dez, como névoa, socos, olhos ou um corredor sem fim. Vale tocar nela.
- **Mudar a própria Sanidade:** **Perdi Sanidade** ou **Recuperei**, e quantos pontos. Vale a mesma regra dos seus botões, com choque, teste de INT e surto. Um cartão avisa você, e **Ctrl+Z** desfaz a perda.
- **Responder ao teste de INT**, quando uma perda de 5 ou mais o pede.
- **Trocar cartas:** em **Sussurrar**, escreva na página do jogador, e a frase aparece em tinta no celular dele. Ele responde por **Escrever ao Guardião**, e só você lê.

Prefere mudar a Sanidade você mesmo? Desmarque **Jogadores mudam a própria Sanidade pelo celular**, na sala dos fones. As cartas continuam. Quem está ausente hoje também só lê e escreve cartas.

Bom saber:

- Os celulares e o computador precisam estar no mesmo Wi-Fi.
- O celular pode ficar com a tela apagada. Em iPhones mais antigos, o som para junto com a tela.
- Se ninguém estiver ouvindo, um surto particular toca na mesa. Um sussurro não, porque entregaria o segredo.
- A página usa http simples. Quem espionar o seu Wi-Fi pode ouvir os sussurros. Escolha bem os seus cultistas.

## Tocar a sessão no Discord

Um bot seu entra no canal de voz e toca a trilha, sem o filtro de ruído que o Discord aplica aos microfones.

1. Abra **Configurações > Mesa Conectada > Transmissão direta no Discord** e siga **Como preparar o bot**. No Developer Portal, crie um aplicativo, abra **Bot** e clique em **Reset Token**.
2. Cole o token no app e aperte **Salvar e conectar**.
3. Aperte **Copiar link de convite**, abra-o no navegador e ponha o bot no seu servidor.
4. Escolha o servidor e o canal de voz, e aperte **Entrar no canal**.

> [!CAUTION]
> O token é a senha do bot. Não o cole em conversas, capturas de tela nem issues. O app o cifra e nunca mais o mostra. Se vazar, gere outro no Developer Portal.

Você também ouve o bot na chamada? Ligue **Silenciar a mesa neste computador durante a transmissão**, ou ponha o bot em 0% só para você. E, se mandar a sua voz modulada pelo bot, silencie o seu microfone no Discord, ou haverá dois de você. Neste jogo, isso raramente é boa notícia.

## Ligar o Foundry VTT

Com o sistema `CoC7`, uma perda de Sanidade na ficha muda a música sozinha. Rolagens forçadas, combate, perseguições e mapas também chegam ao app.

1. Em **Configurações > Mesa Conectada > Integração VTT**, ligue **Ativar ponte local (127.0.0.1)** e aperte **Copiar token**.
2. Aperte **Exportar módulo Foundry VTT** e escolha a pasta `Data/modules` do Foundry. Reinicie o Foundry.
3. No mundo, ative o módulo **Tenebrisona**, abra **Configurar ponte e elenco** nos ajustes dele, cole o token e marque **Ligar ao Tenebrisona**.
4. Com a investigação em **Ao Vivo**, diga na lista do elenco dessa janela quem é cada ficha e aperte **Importar / Sincronizar elenco com o Tenebrisona**. O botão **Importar elenco do VTT**, no Preparo, também cria e liga os investigadores.

Abra o Foundry no mesmo computador do app, no aplicativo dele ou em `http://localhost:30000`. O app nunca escreve nas suas fichas.

O console, os atalhos, as Regiões, os botões em Diários e os limites estão no [guia do módulo](../../integrations/foundry-tenebrisona/README.pt-BR.md).

A seguir: [Atalhos e ajuda](shortcuts-and-help.pt-BR.md)
