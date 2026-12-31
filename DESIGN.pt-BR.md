---
name: Tenebrisona
description: Sonoplastia de terror cósmico para o Guardião, com a clareza de um instrumento
colors:
  ink: "#0a1416"
  surface-sunken: "#100d0b"
  leather: "#15110e"
  surface: "#1d1814"
  surface-raised: "#26201a"
  surface-selected: "#3b2f22"
  bone-bright: "#ece2d0"
  bone: "#d8cbb8"
  bone-dim: "#a89a86"
  line-soft: "#3a2f25"
  line: "#4a3b2c"
  line-control: "#806a52"
  brass: "#c0a080"
  brass-bright: "#d3b594"
  brass-dim: "#6b5842"
  lamp: "#e6bd7d"
  sanity-broken: "#ec9a6c"
  sanity-abyss: "#ff8f78"
  mythos-2: "#5c4326"
  mythos-3: "#6e2f20"
  vacuum: "#050403"
  live: "#b8321f"
  live-text: "#fff4ec"
  danger-surface: "#6e2f20"
  danger-line: "#a65b45"
  danger-line-strong: "#c9745b"
  danger-text: "#f0c4b4"
  danger-text-strong: "#fbe6de"
  danger-quiet: "#e0a08c"
  success: "#8fbcae"
typography:
  wordmark:
    fontFamily: "AonCariCeltic, serif"
    fontSize: "clamp(3rem, min(13vw, 32vh), 15rem)"
    lineHeight: 1
  headline:
    fontFamily: "IM Fell English, Georgia, serif"
    fontSize: "2.125rem"
    fontWeight: 400
    lineHeight: 1.2
  title:
    fontFamily: "IM Fell English, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 400
    lineHeight: 1.2
  body:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
  numeric:
    fontFamily: "Source Sans 3, Segoe UI, sans-serif"
    fontFeature: "tnum, lnum"
rounded:
  sm: "3px"
  md: "6px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.5rem"
  "6": "2rem"
components:
  button:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.bone}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1rem"
    height: "2.5rem"
  button-primary:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.leather}"
    rounded: "{rounded.md}"
  button-primary-hover:
    backgroundColor: "{colors.brass-bright}"
  button-danger:
    backgroundColor: "{colors.danger-surface}"
    textColor: "{colors.danger-text-strong}"
    rounded: "{rounded.md}"
  input:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.bone-bright}"
    rounded: "{rounded.md}"
  badge:
    textColor: "{colors.bone}"
    rounded: "{rounded.sm}"
  microphone-live:
    backgroundColor: "{colors.live}"
    textColor: "{colors.live-text}"
---

# Design System: Tenebrisona

[English](DESIGN.md) · **Português (Brasil)**

Fonte da verdade: `src/shared/assets/styles/tokens.css` (tokens) e `components.css` (componentes). Este arquivo diz o que significam. Uma cor nova entra primeiro lá.

## Overview

**Creative North Star: "O grimório sobre a mesa, à luz de lampião"**

O fundo é petróleo quase preto, com névoa e luz âmbar. Os módulos são couro escuro sobre esse fundo, com bronze nas bordas e osso nas letras. Os títulos têm a irregularidade de um impresso antigo; os controles são sóbrios e exatos, porque o Guardião os usa no escuro, com pressa.

A atmosfera mora no fundo e nos títulos. Dentro de um painel de trabalho não há brilho, textura nem ornamento: o que chama atenção ali é o estado do jogo.

**Características:** escuro por necessidade da mesa · uma cor de acento · tons de couro no lugar de sombras · estado sempre com texto ou forma além da cor.

## Colors

Couro, bronze e osso; o vermelho é raro e quer dizer algo.

### Primary
- **Bronze** (`--color-brass`): ação principal, seleção, foco de atenção. Um botão primário por tela ou modal.
- **Lampião** (`--color-lamp`): o que está acontecendo agora (tocando, rodando) e o anel de foco. `--ring-track` é o lampião apagado, no trecho que falta do anel de andamento.

### Neutral
- **Superfícies**: `--surface-sunken` (campos, trilhas), `--color-leather` (modais, recados), `--surface` (painel), `--surface-raised` (botões, fichas), `--surface-selected` (escolhido).
- **Texto**: `--color-bone-bright` (títulos e valores), `--color-bone` (corpo), `--color-bone-dim` (apoio; não usar sobre `--danger-surface` nem `--live`).
- **Camadas sem conteúdo**: `--backdrop` (atrás de tudo), `--veil` (sob um modal), `--tint` (realce ao passar o cursor).
- **Acabamento**: `--frame-line` (moldura de módulo e aba), `--rule-brass` e `--rule-brass-center` (filete que some na ponta), `--brass-face` (botão primário), `--tag-face` (fundo de badge) e `--plaque-face` (placa de couro).
- **Linhas**: `--line-soft` e `--line` separam conteúdo; `--line-control` desenha botões e campos (3:1).

### Estados do jogo

| Estado | Como aparece |
|---|---|
| Sanidade do grupo 50 ou mais | `--sanity-normal`, "som limpo" |
| Abaixo de 50 | `--sanity-stressed`, "som abalado" |
| Abaixo de 20 | `--sanity-broken`, "som quebrado" |
| Abaixo de 10 | `--sanity-abyss`, "no abismo", com borda própria |
| Mythos I / II / III | seleção neutra / `--mythos-2` / `--mythos-3`, sempre com o numeral |
| Vácuo | fundo `--vacuum`, borda de osso, texto "Vácuo ativo"; visível em qualquer parte do Ao Vivo |
| Rolagem forçada em curso | contorno `--color-lamp`; no Preparo, dado e "Rolagem ativa" no lugar do sinal do Vácuo (os dois nunca coincidem) |
| Microfone aberto | fundo `--live` cheio, ícone e "Microfone aberto", ou "Terminar gravação" no Criador de Vozes; nenhum outro elemento usa esse vermelho |
| Modo Diálogo | contorno `--color-lamp` de espessura dobrada no botão dele, e "Diálogo: reduzida" na linha da música, no Submix |
| Canal do Submix mexido | um selo no canto do botão "Submix": seta para baixo com um volume abaixo de 100%, alto-falante cortado com um canal silenciado |
| Cicatriz sonora | texto e ícone próprios junto da sanidade do grupo |
| Erro e destruição | `--danger-*` |
| Concluído | `--success` |

A cor vem do estado calculado em `src/state/`; a tela nunca compara pontos de sanidade.

### Named Rules
**A regra do sinal.** Cor nunca é o único aviso: todo estado tem palavra, ícone ou forma.

## Typography

**Letreiro:** Aon Cari Celtic, só no `TENEBRISONA` da tela inicial.
**Títulos:** IM Fell English, peso normal.
**Interface:** Source Sans 3, para todo o resto.

### Hierarchy
- **Headline** (`--text-3xl`): nome da tela. Na sessão, `--text-2xl`, para sobrar altura.
- **Title** (`--text-xl`): seções, fichas, modais.
- **Ênfase** (`--text-l`): nomes em botões grandes do Ao Vivo.
- **Body** (`--text-m`): textos e controles; até 70ch em parágrafos.
- **Label** (`--text-s`): apoio e badges. Nada menor que isso.

### Named Rules
**A regra do número.** Sanidade, BPM, horário, volume, contagem e duração usam `.numeric`: algarismos alinhados, que não dançam ao mudar. IM Fell não escreve números de jogo.
**Sem texto acima do título.** O título se sustenta sozinho; não há sobretítulo pequeno.

## Layout

- Espaços `--space-1` a `--space-6`: apertado dentro do grupo, folgado entre grupos.
- O módulo ocupa a janela, menos o console de baixo. Nada passa da largura; só listas rolam.
- **Preparo:** abas, um assunto por vez. A partir de `78rem`, o cabeçalho tem uma linha e os sinais ficam no fim da linha das abas; abaixo disso, na segunda linha do cabeçalho. **Ao Vivo:** três estações, "Mesa e Sanidade", "Palco sonoro" e a da tensão, cada uma com moldura inteira (`.station`). As duas primeiras têm um título enxuto; a terceira tem no lugar dele as abas "Tensão" e "Perseguição", sem rolagem da página, de 800×600 para cima. Um conjunto sem nada para hoje (cenas, playlists, loops, voz) não ocupa lugar. Nada muda de lugar quando o estado muda. As saídas da investigação só existem no Preparo, longe dos botões de modo: um clique perdido não encerra a sessão.
- Alvos: 40 px no mínimo; 44 px ou mais no Ao Vivo; os de disparo, maiores.
- Quebra em `60rem`. O Ao Vivo passa ao modo compacto antes, com menos de `75rem` de largura ou `43rem` de altura: cenas, playlists e loops dividem um painel. O tamanho das estações não depende do estado do jogo.
- **Pé do Preparo** (`Readiness`): uma linha diz o que o Ao Vivo vai ter, e cada item leva à sua aba; arquivos ausentes levam ao Liber Azathoth, já filtrado. Em janela pequena, só no Dossiê.

## Elevation & Depth

Profundidade por tom: cada nível é um couro mais claro. Sombra só no que flutua, sempre neutra e deslocada: `--shadow-raised` (console, painel) e `--shadow-overlay` (modal). Sem halo colorido.

**Controles como peças de um instrumento de 1920.** Uma tecla tem um fio de luz no alto (`--key-light`); o que está apertado, escolhido ou é campo de texto tem sombra por dentro (`--key-sunk`). É só isso: sem textura nem relevo maior. No Ao Vivo os controles ficam lisos: `.feature-session.is-live` desliga esses tokens, para nada competir com o estado do jogo.

**Filetes.** O cabeçalho de uma tela, o título de um modal e os títulos de seção têm embaixo um filete de latão que some para a direita (`.has-rule` ou `--rule-brass`). Um por título, nunca entre itens de uma lista: esses usam `--line-soft`.

## Shapes

Cantos de `--radius` (controles, painéis) e `--radius-s` (badges). Bordas de 1 px por inteiro; nunca uma faixa de um lado só. Tracejado quer dizer "solte aqui" ou "ainda não".

## Components

Classes em `components.css`, com especificidade zero (`:where`).

- **Botão**: `button`; `.is-primary`, `.is-quiet`, `.is-danger`, `.is-quiet.is-danger` (abre a confirmação), `.is-icon` (exige `aria-label`). Ligado: `aria-pressed`, com fundo aceso e borda de espessura dobrada.
- **Anel de andamento** (`src/shared/ui/playback-ring`): a borda do botão de um som que toca. A luz do lampião parte do topo, no sentido horário, e anda na mesma velocidade em todos os lados; o trecho que falta fica em `--ring-track`. Num efeito, fala ou faixa, uma volta vai até o fim, ou até a próxima faixa entrar; num loop, é um ciclo, e a introdução tem uma volta só dela. Um efeito disparado de novo recomeça o anel. Vale para efeitos, loops e playlists, no Preparo e no Ao Vivo, e para a prévia na linha do Liber. É só desenho (`aria-hidden`): ícone, fundo e cor do texto já dizem que toca. Fica antes da capa, com 2 px por dentro, e não muda o tamanho do botão. Com movimento reduzido, anda em 12 marcas, como as horas de um relógio.
- **Aba**: `.index-tab`, em IM Fell, como as divisões de um índice; a aberta usa `--surface-selected` e borda de latão. Vale no Liber, no Preparo e em Configurações, sempre por `src/shared/ui/index-tabs`.
- **Placa**: `src/shared/ui/plaque-button`, um selo pequeno com o nome numa placa de couro. Nos cantos da tela inicial e na barra de baixo ("Menu principal" e "Parar tudo"), sempre fora do painel. "Parar tudo" tem o anel de brasa e a borda `--danger-line`; nunca `--live`.
- **Escolha única**: `.segments` com `aria-pressed`.
- **Campo**: `.field` com `label`; erro com `aria-invalid` e texto ligado por `aria-describedby`.
- **Badge**: `.badge`, para fatos curtos (tipo, BPM, tom, investigadores insanos ou mortos), com ícone quando ele ajuda a distinguir.
- **Recado**: `.message`, `.is-error` (com `role="alert"`), `.is-success`.
- **Vazio**: `.empty-state`: o que vai aparecer aqui e o botão para começar.
- **Modal**: `src/shared/ui/modal` (`<dialog>` nativo: `Esc`, foco preso e devolvido), com `.actions` no fim: Cancelar, depois a ação. Quando o conteúdo rola, as ações e o erro logo acima delas ficam presos embaixo, sempre à vista.
- **Volume**: `src/shared/ui/volume-slider`.
- **Modo Diálogo e Submix** (`SubmixControls`), entre a Sanidade e o volume geral no Ao Vivo e no Preparo largo; no Preparo estreito, no fim da primeira linha, em cima do volume. São dois botões de 44 px de altura e largura fixa. Até `100rem` são só o ícone, com a tecla `L` embaixo no do Diálogo; o nome dele volta no Ao Vivo a partir de `75rem`, e o do Submix acima de `100rem`. O selo do Submix fica por cima do canto e não muda a largura.
- **Painel do Submix**: placa de couro (`--color-leather`, `--frame-line`) ancorada no botão, na camada de cima (`popover`), sem mover nada. Uma linha por canal, com botão de silenciar, nome e volume; a segunda linha do nome existe sempre, para "Silenciado" ou "Diálogo: reduzida". `Esc` fecha só o painel e devolve o foco, sem cancelar a cena. Um clique fora fecha e ainda faz o que faria: ao vivo, ninguém clica duas vezes. "Restaurar equilíbrio" fica `aria-disabled` quando não há o que restaurar, para o foco não se perder.
- **Dossiê no Ao Vivo** (`LiveDossier`): o nome da investigação, no cabeçalho, é o botão que o abre, com a tecla `J`; o Ao Vivo não ganha outro controle, e a largura do botão não muda com o Vácuo. O painel cobre exatamente o Palco sonoro: a Sanidade, a tensão e o microfone continuam à vista e ao alcance. Abre em leitura, para as teclas da sessão valerem, e só "Editar" traz o campo de texto. Um clique fora não o fecha; `J`, `Esc` e o X fecham, e `Esc` não cancela a cena. Os recados do palco aparecem dentro dele.
- **Capa**: `SoundCover`, na lista e no editor do Liber: miniatura com lugar fixo, mesmo sem imagem, e sem nome próprio, porque o título está ao lado.
- **Fundo de capa em botões de disparo** (`CoverBackdrop`), no Preparo e no Ao Vivo: a capa do som atrás do texto do botão, como atmosfera, nunca como informação. As regras estão em [Fundo de capa](#fundo-de-capa-em-botões-de-disparo).
- **Linha da Biblioteca** (`rows.css`): colunas fixas, na mesma ordem para todos os sons: seleção, capa que toca a prévia, título, fatos, volume, favorito e ações. A partir de `75rem`, uma linha só; abaixo disso, duas. Tag é botão que filtra, com o alvo mais alto que o desenho.
- **Barra de lote**: só existe com sons selecionados, acima da lista, e diz quantos deles os filtros escondem. Remover fica por último e abre a confirmação com os usos e o que se perde.
- **Filtros**: a busca e os tipos sempre à vista; o resto num painel que o botão "Filtros (n)" abre. Cada tag escolhida vira uma peça que se tira com um clique.
- **Ficha do Grimório**: uma gaveta (`<details>`) fechada no editor, só com os campos do tipo do som. A cor do marcador (`data-accent`) sempre vem com o nome dela, e no Preparo aparece como um quadrado pequeno, nunca como faixa.
- **Dica**: o nome visível vem antes; dica só complementa ícones do console, ao lado da barra, sem cobrir o módulo.
- **Agora no palco** (`NowPlaying`): caixa de altura fixa no topo do Palco sonoro, com o que toca e quatro botões que nunca somem: Atmosfera, golpear um sting, encerrar a cena e próxima faixa. Encerrar faz o mesmo que `Esc`: com duas cenas, a Sequencial acaba primeiro, e o nome do botão diz qual. O GO só tem lugar quando uma cena da noite tem uma deixa, e acende (lampião, borda dobrada) quando ela aguarda; até `60rem`, ele fica no lugar do golpe sorteado, e os stings continuam na Atmosfera. Sem espaço para tudo, a cena fica com a primeira linha e os loops viram uma contagem; o leitor de tela recebe os nomes.
- **Cena**: Contínua com `PiWavesBold`, Sequencial com `PiListNumbersBold`; o ícone sempre acompanha o nome. Ativa, a Contínua diz quantas camadas se ouvem no nível atual, e a Sequencial mostra o passo.
- **Níveis de um som na cena**: três teclas `I`, `II`, `III` (`.segments.layer-levels`) na linha de cada stem, ambiência e sting. São independentes, cada uma com `aria-pressed` e o nome do nível; a última ligada fica `aria-disabled`, porque um som sem nível nunca tocaria. Na lista estreita, o nome fica em cima e os controles embaixo.
- **Ficha da Cena Contínua**: o som que não toca em todos os níveis leva os seus entre parênteses, "(II–III)" ou "(I, III)". Com a cena ligada, "Testar nível" muda o Mythos Meter ali mesmo; é a última linha, para nenhum botão sair do lugar. No Ao Vivo, quem muda o nível é o próprio medidor.
- **Painel da Atmosfera** (`AtmosphereMix`): como o do Submix, ancorado no botão e na camada de cima, sem mover nada; `Esc` fecha só o painel. Traz a Macro-Intensidade, uma linha por camada (ligar, nome, volume) e os stings pelo nome. Um selo no canto do botão diz que a cena não está como foi preparada, com o sinal de pausa se os stings automáticos estão pausados.
- **Encontro de faixas** (`HarmonyLink`, só no Preparo): entre duas músicas seguidas de uma playlist, uma linha com ícone e palavra diz como elas se encontram. Nunca é só cor, nem alerta: tons que não combinam também tocam, com o véu.
- **Ordenar por harmonia**: ação comum da ficha da playlist, a partir de três músicas com BPM ou tom. Fica desligada quando elas já estão em ordem.
- **Transição entre faixas**: um controle deslizante com o valor escrito ao lado; em zero, diz "Corte seco".
- **Movimento 3D**: sempre um `<select>` com o nome do caminho escrito ("Aproximar pela nuca"), sem mapa nem animação. No editor, os dois controles de alcance e velocidade só existem com um caminho escolhido, e uma dica lembra que "Lado" passa a ser de onde o som vem. Num surto em "Automática do surto", o caminho que ela usa vem escrito ao lado. O Ao Vivo não mostra nada disso: o movimento é preparado antes.
- **Escolher um som** (`SoundPickerModal`): busca, favoritos, tipo, coleção e época, com prévia na linha. Vale para cenas, playlists, repertório e efeitos do Liber, no lugar de um `<select>` com a biblioteca inteira.
- **Fora do Ao Vivo**: cartão tracejado, para o que está guardado no Preparo e para o investigador ausente.
- **Abas da estação da direita** (`TensionStation`): `.segments` de 44 px, com "Tensão" aberta ao entrar. Os dois painéis ficam sempre montados, e o fechado só recebe `display: none`: trocar de aba não reinicia nada nem move as outras estações. A segunda linha de cada aba tem lugar fixo e mostra o que está ligado na aba escondida: microfone e rolagem forçada em "Tensão", a distância em "Perseguição".
- **Perseguição** (`src/features/chase/`): cinco degraus de distância à esquerda, de "Distante" no alto a "Na nuca" embaixo, e as ações à direita. O degrau atual tem número, nome e borda dobrada, além da cor: lampião de 5 a 2 e `--danger` em 1. Antes de começar, o contorno de osso marca de onde ela vai partir. Os botões que não servem agora ficam no lugar, desligados. O pé troca "Iniciar Perseguição" por "Escaparam" e "Capturados", no mesmo espaço; os desfechos só respondem ao clique, porque uma tecla esbarrada encerraria a cena. No Preparo, o cabeçalho ganha um sinal que leva à aba Tensão.
- **Ícones**: Phosphor preenchido (`react-icons/pi`, terminação `Fill` ou `Bold`), com `aria-hidden`. Os selos, inclusive os dos cantos, usam só Game Icons (`react-icons/gi`), a 37% do tamanho do selo, ou 48% nos pequenos; nos botões, ícones de 1.25rem. Sem emoji nem sinais Unicode como ícone.

- **Tecla de atalho fora de um botão**: desenho de tecla (`kbd` com borda e relevo, em `components.css`) e uma palavra do que ela faz, como "`C` alterna". A letra sem moldura só existe dentro de um botão. Todo atalho aparece em Configurações > Biblioteca & Atalhos > Atalhos e obedece ao modo escolhido lá.
- **Abas de Configurações**: quatro, com o componente do Liber: Áudio & Voz, Mesa Conectada, Biblioteca & Atalhos e Sistema & Sobre. Cada uma tem duas colunas, ou uma em janela estreita. Um problema em aparelho, Discord, VTT, banco ou cópias de segurança põe o aviso de lampião na aba dele, para não ficar escondido nas outras.
- **Dispositivos e Integração VTT** (Configurações): campos comuns. O estado da ponte (`.settings-indicator`) tem sempre ícone e palavra, nunca só cor. O token não aparece na tela: vai direto para a área de transferência.
- **Transmissão direta no Discord** (Configurações > Mesa Conectada): o estado usa o mesmo `.settings-indicator`, com ícone e palavra. O campo do token é de senha e some depois de salvo; ficam "Trocar token" e "Remover token". Um canal sem permissão continua na lista, desligado, com o motivo escrito. O guia de criação do bot fica fechado (`<details>`).
- **Sinal do Discord** (`.signal-discord`): no Preparo, junto dos outros sinais, com o nome do canal na dica. É um `<p>`, não um botão, porque só informa. O Ao Vivo não o mostra; uma queda aparece como recado sobre os decks, sem mover nada.
- **Fones da Mesa** (Preparo): fechada, a sala é um botão; aberta, uma faixa acima das fichas, e cada ficha ganha a linha do fone (conectado, sinal fraco ou sem fone, "QR e link", "Sussurrar"). Onde as alucinações começam tocando se escolhe em Configurações > Mesa Conectada.
- **Importar elenco do VTT** (Investigadores): botão secundário, só quando a mesa tem atores sem investigador. Abre uma lista em que cada ator vira um investigador novo, se liga a um que já existe ou fica de fora; nada é criado antes de confirmar.
- **À beira da morte** (`features/vital`): no Ao Vivo, um botão de coração de 44 px na linha das ações do surto, com borda e ícone em `--color-lamp` enquanto a pessoa não está bem. Na ficha do Preparo, o mesmo botão fica ao lado de +1, sem dar altura à ficha. Os testes ocupam exatamente o lugar dos dez números, porque quem está inconsciente não perde Sanidade: nenhum controle anda. Falhar em CON troca o próprio botão por "Confirmar morte", que se desfaz ao perder o foco. No cartão, a vida vem antes da mente.
- **Epílogo** (`features/epilogue`): janela larga com as pessoas em cima, o que se faz à esquerda e os dados à direita. O número de antes fica riscado ao lado do novo, como numa ficha de papel, antes de valer. O lugar do resultado e de **Aplicar** não muda de uma escolha para outra. Encerrar o capítulo pede uma segunda tela, com o nome dele.
- **QR Code** (`SeatModal`): a primeira folha do tomo do jogador, com "Este tomo pertence a", o nome e o código em tinta sobre `--tome-page` (7.5:1, porque a câmera precisa do contraste). É a única área clara do app, com os cartões que chegam dos celulares. Tem margem de 4 módulos e o link escrito ao lado.
- **Aviso do celular** (`PhoneNews`): um cartão da mesma folha, por cima do palco e nunca da Sanidade, da tensão ou do microfone. Uma mudança de Sanidade sai sozinha em 8 s; uma carta espera por "Guardar" ou "Responder" e passa na frente. Não empurra nada.
- **Sussurro no Ao Vivo**: um botão de ouvido, de 44x44, ao lado das ações do surto. O lugar dele existe enquanto a sala ou a ponte VTT está aberta, com ou sem ouvinte: quem entra ou sai não move nada.
- **Surtos no celular** (`whisper-omens.ts`, `whisper-omen-shaders.ts`): um efeito por surto, desenhado em WebGL atrás do texto; só a névoa e o escuro do desmaio passam na frente; nesse escuro, o primeiro toque só acorda, sem apertar botão. O mostrador faz parte de cada cena: é a pupila, a garganta, o rosto, a porta no fim do corredor. O desenho escurece atrás do nome e das palavras, e nada dele recebe o toque no lugar dos botões. As cores saem dos tokens. Num celular lento, o desenho perde resolução antes de perder quadros; com movimento reduzido, é uma imagem parada; sem WebGL, ficam só a cor da página e a frase. Só aparecem durante o surto; à beira da morte, o coração tem prioridade.
- **Página do celular** (`whisper-page.ts`, `whisper-page-style.ts`, `whisper-tome.ts`): um tomo. Fechado, a capa de couro com o emblema de 99 traços e um só botão; o toque a abre em 1,5 s. Aberto, o mesmo emblema vira o mostrador: um traço por ponto de Sanidade, cheio, perdido ou tomado pelo Mythos, e em sangue os que se está para perder. A página se estraga com a faixa de Sanidade (`data-mood`) e vira noite no surto, no abismo e no fim. O estado da conexão e o volume ficam no pé, fora do livro. As cores repetem `tokens.css`, com um teste que compara as duas. Com movimento reduzido, tudo troca sem animação. Nunca diz que som toca.

### Fundo de capa em botões de disparo

`src/features/soundboard/CoverBackdrop.tsx`, com a escolha da imagem em `button-cover.ts`. Vale para efeitos, falas, loops, playlists e cenas, e para o título das fichas de cenas e playlists no Preparo. Não vale para as ações comuns, os selos nem a lista de investigações.

**Qual capa**
- Efeito, fala e loop: a do próprio som.
- Playlist: a da faixa que toca; parada, a da primeira faixa que tem capa. Uma faixa sem capa deixa o botão liso: a imagem de outra diria a música errada.
- Cena Contínua: a primeira ambiência ligada com capa; depois, a faixa ou a playlist; por fim, os stings. Cena Sequencial: o primeiro som que ela toca e que tem capa.
- Sem capa, ou se a imagem falhar, o botão fica como sempre foi, sem ícone quebrado e sem lugar vazio.

**Estados**

| Estado | Imagem | Véu |
| --- | --- | --- |
| Parado | `--cover-rest` | `--cover-veil`, de couro para tinta |
| Cursor ou foco | inteira | o mesmo |
| Tocando | `--cover-on`, também sob o cursor | `--cover-veil-on`, quente, com o anel de andamento por cima (nas cenas, a borda dobrada do lampião) |

**Regras**
- `--cover-tone` escurece e dessatura toda imagem, para o couro, o latão e o osso continuarem sendo as cores da tela.
- Texto e `kbd` têm 4.5:1 ou mais até sobre uma capa toda branca, em todos os estados. `e2e/button-covers.e2e.mjs` mede pixel a pixel; mudou um token `--cover-*`, rode essa suíte.
- A camada é absoluta, `aria-hidden` e sem cursor: com ou sem capa, o botão tem o mesmo tamanho e o mesmo nome.
- O andamento da cena (`.scene-progress`) fica sobre a capa e sob o texto.
- A capa é o último filho do botão. A única animação é a opacidade, que `data-motion='reduced'` desliga.

### Sons da interface
`data-ui-sound` marca quem navega: `key` nos selos do console, `small` em placas, abas, segmentos, abrir, voltar e botões de modal. Não use em slider, em botão que dispara áudio nem em ação que se repete, como −1 de Sanidade. No Ao Vivo, nenhum toca.

### Movimento
De 150 a 250 ms, com `--ease-out`, só para mostrar mudança de estado. Nada entra em cena sozinho dentro de um módulo. `:root[data-motion='reduced']` desliga. O fundo WebGL para com um módulo aberto.

- **Abertura:** o primeiro quadro sai com o console, os cantos e o título invisíveis. A opacidade vem do relógio da cena (`intro-vars.ts`), nunca de um efeito depois da pintura.
- **Console:** do menu para a barra e de volta, cada selo viaja em 440 ms de onde está (`console-morph.tsx`), também se a viagem for interrompida. Os textos somem antes de ele encolher e voltam depois de ele crescer. Com movimento reduzido, a troca é direta.
- **Cursor parado não aponta:** depois da troca, um selo que chegou debaixo do cursor só acende quando o cursor se move (`data-still`, em `use-last-input.ts`). O anel de foco só aparece para quem usou o teclado.

## O tomo no celular

A página do jogador é um objeto, e não um painel. Aqui a textura, a luz e o ornamento são permitidos; as regras de leitura não mudam.

- **Matéria:** couro, latão e papel vêm de fotos em domínio público. A luz é uma vela, no alto e à esquerda, em todas as cenas.
- **Um surto, uma imagem:** cada um se diz em uma frase, usa a página inteira e não repete a ideia de outro.
- **Transição:** as cores da página mudam em 1,5 s. O efeito entra em 1,6 s, sai em 1,3 s e, quando outro vem em seguida, some em 0,7 s antes dele.
- **Leitura:** a imagem abre espaço para o nome, a Sanidade e o texto do surto, sem recorte visível. Botões e campos têm fundo próprio.
- **Sem susto físico:** nada pisca mais de 3 vezes por segundo. Com o movimento reduzido, fica uma imagem parada.

## Do's and Don'ts

- **Faça** o estado que muda o som aparecer sem procurar.
- **Faça** erros dizerem o que houve e o que fazer.
- **Não** use neon, vidro, brilho colorido em painel, texto com gradiente nem faixa lateral.
- **Não** crie grade de cartões iguais quando uma lista resolve.
- **Não** use cor crua no CSS de uma tela.

### Exceções aprovadas da tela inicial
Pedidas pelo dono do produto e restritas a `src/shared/ui/title-logo`, `src/shared/ui/abyss`, `src/shared/ui/seal`, `src/shared/ui/keeper-console` e `src/features/home`. Nunca dentro de um painel; da mesma família, só as placas ficam na barra de baixo dos módulos.

**A cena.** Uma queda entre estrelas e nuvens até algo enorme que as esconde, todo preto. Um olho se abre nele, e a pupila cresce até virar um eclipse com tentáculos, o fundo de repouso. São 9 s na primeira vez em cada janela, sem nenhum texto e sem tela vazia; qualquer clique ou tecla leva ao eclipse em 1 s, sem passar pelo olho. Nada pisca. Depois, o olho volta de vez em quando, e sempre que uma opção é apontada: ele olha para ela, mesmo quando ela foi escolhida pelo teclado. A luz acompanha o volume da música do menu.

O olho do eclipse tem pupila em fenda, com pontas afiadas; fibras que saem dela; um anel de brasa em volta; e só um fio de reflexo na córnea, que anda menos do que a pupila. As pálpebras são o próprio escuro em volta: abrem por igual, num movimento só, e a luz da íris vem com elas; quase fechado, o olho não mostra nenhuma listra. Nenhuma tem contorno, dobra nem sombra própria. Um anel preto, de corte nítido, segura a íris. A pele em volta é fosca e escura como a dos tentáculos: no corpo, só a íris brilha.

Os tentáculos e o eclipse são um corpo só: as bases são largas, a pele se estica entre elas sem nenhum canto, e a mesma lâmpada sombreia tudo. A luz que escapa por trás segue esse contorno, com um fio aceso na borda.

**Selos** (`seal.tsx`), no lugar de botões comuns: um medalhão, com aro de latão fundido, graduado e iluminado de cima, e um prato côncavo de obsidiana com runas inventadas. Por dentro, todos são iguais: as runas, um anel e o ícone, sem figura. O que muda é a luz. O eclipse toma a mesma cor.

| Selo | Luz |
|---|---|
| Investigações | âmbar, `--aura-lantern` |
| Liber Azathoth | verde-água, `--aura-depths` |
| Configurações | violeta, `--aura-astral` |
| Sair | brasa, `--aura-dusk`; nunca `--live` |

- Adormecido, é todo de latão. Com o cursor, o foco, ligado ou aberto, as runas e o anel acendem, e as runas giram. Com o cursor ou o foco, o medalhão também sobe, e os irmãos escurecem.
- Ao clicar, só o prato afunda dentro do aro, em 65 ms, e solta um anel de luz.
- Os quatro selos têm o mesmo aro e são as estrelas maiores de uma constelação: linhas finas passam por trás deles e ligam sete estrelas pequenas, que cintilam. As linhas param antes de cada estrela, também com ela acesa. As estrelas flutuam poucos pixels e levam as linhas com elas, e a cada dez segundos uma luz percorre o caminho todo e acende uma por uma. Com movimento reduzido, tudo fica parado. Investigações e Configurações ficam um pouco mais altos. Com um selo apontado, a cor dele acende as duas estrelas vizinhas e corre pelas linhas até ele. Na abertura, cada linha é traçada junto com o selo dela. Ao abrir um módulo, a constelação se apaga no mesmo tamanho. Uma sombra sem borda atrás dos selos garante a leitura do texto.
- Nos cantos, o nome fica numa placa de couro escuro com filete de latão, que sai de trás do selo. Só o Continuar não tem placa: o texto fica solto, com sombra.
- O alvo é o botão inteiro, só com o nome escrito embaixo, sem descrição nem enfeite, e não se move com o selo. Nos módulos e nos cantos, os selos são pequenos e sem runas.
- O movimento pode passar um pouco do ponto e voltar. Com movimento reduzido, o selo só acende.

**O título** é osso com luz em cima e sombra fria embaixo, a única exceção à regra do texto com gradiente. Perto da borda do eclipse, as letras pegam a cor dele. As letras são só letras: o único olho da tela é o do eclipse. De tempos em tempos, um clarão passa pelas letras. A sombra e o calor em volta são desenhados uma vez por tamanho (`title-glow.ts`): borrões grandes em `text-shadow` param a tela a cada volta ao menu.

**A troca de tela.** O que sai apaga em 0,2 s, e o que entra começa pouco antes do fim disso. Só mudam `opacity` e `transform`, sem borrão. O eclipse fica parado durante a troca e volta a se mover 0,6 s depois da volta ao menu. O letreiro, o grão e o selo "Sair" não saem da página: ficam escondidos, sem foco nem clique, porque recriá-los custa caro bem no meio do movimento.

As cores da cena ficam em `scene.ts`, porque não servem a mais nada. Uma camada de grão e vinheta cobre só o fundo da tela inicial, nunca as letras, e pode ser desligada.
