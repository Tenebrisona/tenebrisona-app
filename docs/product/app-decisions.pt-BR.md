# Decisões de comportamento

[English](app-decisions.md) · **Português (Brasil)**

Como o app se comporta em casos que os requisitos não dizem, e por quê. As decisões de arquitetura estão em [docs/adr](../adr); as regras do jogo, em [cthulhu-mechanics.pt-BR.md](cthulhu-mechanics.pt-BR.md).

## Sessão e Sanidade

- O Eco do Mito dura 3 s, e não os 60 a 90 s do requisito original: na mesa, o nível anterior parecia não acabar.
- A pausa da sessão só para a contagem do tempo; o som continua.
- O Vácuo também cala as falas gravadas; só a voz ao vivo e o zumbido continuam.
- Com uma mudança de investigador por salvar, nenhuma investigação abre: reler o banco a perderia.
- O investigador escolhido no Ao Vivo continua escolhido mesmo fora de jogo, para a perda não ir a outra pessoa.
- Soltar o botão de Forçar a Rolagem mantém o suspense; os botões, o sinal no cabeçalho ou "Parar tudo" encerram.
- O Ao Vivo não tem botão de saída: sai-se pelo Preparo, para um clique perdido não encerrar a sessão.
- Um surto que vem do Foundry vale em qualquer fase e traz a insanidade que faltava, sem mexer na Sanidade. Desfazer uma perda não desfaz um surto que não dependia dela. Quem perdeu toda a Sanidade não tem surto.
- Encerrar o dia não conta para quem está ausente: a perda do dia dele continua até a próxima sessão em que ele joga.
- Uma investigação nova sem coleção mostra a biblioteca inteira no Ao Vivo. Ligar uma coleção passa a mostrar só ela, a não ser que já haja um repertório escolhido.
- Uma cena de tipo contínuo por vez; uma sequência roda por cima dela, e `Esc` encerra a sequência primeiro.
- O microfone fecha 50 ms depois do clique, para a voz sumir sem estalo.
- O Dossiê do Ao Vivo abre em leitura: um campo de texto com o foco engoliria as teclas da sessão. Depois de uma anotação rápida, o foco volta para a leitura pelo mesmo motivo. Uma anotação que não cabe é recusada, nunca cortada. Ela também vai para a linha do tempo, e portanto para o arquivo exportado, como foi escrita: editar o Dossiê depois não a muda.
- Quando a tela falha, o som continua até o Guardião parar: um silêncio repentino seria pior para a mesa. Voltar ao app leva à tela inicial, e "Continuar" reabre a investigação, ainda no Ao Vivo.
- A linha do tempo é salva em até 2 s, e não a cada evento, para os de um mesmo momento irem juntos.

## Submix e Modo Diálogo

- Um canal silenciado e o Modo Diálogo nunca são salvos: acabam ao encerrar a investigação ou abrir outra. Ir ao menu ou ao Liber no meio da noite os mantém.
- Tudo o que toca numa playlist é música para o Submix, também um ambiente. Um efeito ou uma fala dentro dela segue o canal do seu tipo.
- As falas gravadas não têm canal no Submix. As prévias do Liber e do Preparo também não passam por ele: soam como o arquivo é.
- Um efeito silenciado não baixa a música, mesmo com "Baixar música ao tocar".

## Atalhos fora do app

- Vêm desligados, e o app só segura as teclas do sistema enquanto uma investigação está na tela. No menu, no Liber e em Configurações, elas voltam aos outros programas.
- Não há opção só com `Ctrl+Alt`: no Windows, isso é o `AltGr`, que digita `/` e `?` em teclados brasileiros.
- O sistema não avisa quando uma tecla é solta. Por isso, fora do app, Forçar a Rolagem não é segurar: um toque começa, `S` ou `F` responde, e outro toque desiste.
- Uma tecla segurada se repete. Os comandos ignoram um segundo toque por 1,1 s, para o Vácuo não ligar e desligar. Os efeitos aceitam toques rápidos, então segurar um pode tocá-lo duas vezes.
- Eles valem mesmo com uma janela do app aberta: o Guardião está em outro programa e não a vê.

## Cenas, stems e transições

- Os stems trocam de música juntos: entram no mesmo compasso da música anterior, e o tom da troca vem do primeiro que se ouve. A velocidade deles nunca muda, para não se desencontrarem.
- Os stems são a música da cena: outra faixa ou playlist toma o lugar de todos, e o contrário também. Duas cenas com um stem em comum continuam a mesma música; sem nenhum em comum, a nova começa do início.
- Um stem mudo continua tocando em silêncio e não conta como camada ativa. Arquivos que diferem em até 0,1 s são cortados no tamanho do menor; com mais que isso, o formulário avisa que eles vão se desencontrar.
- Até 15 min somados, os stems ficam decodificados na memória (cerca de 350 MB no pior caso); acima disso, são lidos aos poucos. Um arquivo de mais de 10 min que só o navegador lê entra com alguns milissegundos de diferença.
- A cena que troca as camadas do Mythos conserva o ambiente do Nível I e só silencia as dos Níveis II e III. Se nenhum arquivo dela existe, o drone volta.
- A troca no fim da faixa dura os compassos inteiros mais próximos do tempo pedido: com 3 s, um ou dois; com 10 s a 120 BPM, cinco. Uma faixa curta cede no máximo a metade dela.
- Só músicas e ambientes se sobrepõem numa playlist. Falas e efeitos são ouvidos até o fim.
- Só a música tocada da memória (com corte curto) acerta o andamento durante a troca. Num arquivo tocado inteiro, a emenda do loop conta amostras e não admite outra velocidade.
- O botão de parar um som corta em 30 ms, a não ser que o som tenha o seu próprio fade de saída. O passo "Parar loop" de uma cena continua com 0,8 s.
- O filtro da troca fica sempre no caminho do loop, aberto: ligá-lo na hora dava um estalo raro.
- Uma playlist volta na faixa em que estava, do começo dela. Os stems de uma cena também: voltam juntos, do começo, no nível de agora.
- O que o Guardião muda na Atmosfera vale até a cena acabar e nunca é salvo. Iniciar a cena de novo, salvá-la no Preparo ou ir para outra volta ao preparado, também a pausa dos stings.
- A Macro-Intensidade em 50% é a cena como foi preparada. Em 0%, as camadas e os stings ficam com um quarto do volume, e a espera entre stings é 2,5 vezes maior; em 100%, 1,6 vez o volume, sem passar de 100%, e a espera cai para 0,4. A faixa ou a playlist da cena não muda: para ela, há o Submix.
- Um stem desligado na Atmosfera segue em silêncio, para voltar no passo dos outros. Um ambiente desligado para, e volta do começo.
- Pausar os stings só para os sorteados: o que o Guardião pede pelo nome toca. No Vácuo, nenhum toca.
- O GO só vale enquanto a cena aguarda uma deixa; apertado antes, não pula nada. A espera do passo seguinte conta a partir dele.
- O passo que troca a Cena Contínua não reinicia a que já toca. Cancelar a sequência deixa a cena nova tocando. Excluir uma cena tira os passos que iam para ela.
- A tecla do GO é `O`: `G` é da perseguição, e a barra de espaço apertaria o botão com o foco.

## Perseguição

- No fim de uma perseguição, só volta a música que ela tirou. Se o Guardião trocou de cena ou de música no meio, a escolha dele fica; um ambiente que ele parou continua parado.
- "Capturados" e "Escaparam" encerram o Vácuo, também quando vêm do VTT: sem isso, o golpe não seria ouvido.
- Em 800x600, os quatro botões de ação da perseguição ficam empilhados ao lado dos degraus, porque lado a lado o texto não caberia.

## Som em movimento 3D

- O som em movimento vira mono antes de se mover: um ponto no ar não tem lados. Um ambiente estéreo perde a largura.
- O navegador lê as medidas dos ouvidos (cerca de 0,2 s) quando o primeiro som em movimento é preparado. Como os surtos se movem no automático, isso acontece ao abrir o app.
- A espera por essas medidas usa um canto mudo do próprio `AudioContext`. Com um `OfflineAudioContext`, o Chromium congelava a página de vez em quando ao recarregá-la (1 em 157 recargas; depois da troca, 0 em 660).
- Com movimento, "Lado" escolhe só de que lado o som vem; no centro, o lado é sorteado a cada disparo.
- Num slot que precisa ficar baixo, como o zumbido, o movimento baixa o som em 6 dB, porque um ouvido pode levantar os agudos.

## À beira da morte

- O app não conta pontos de vida: só sabe quem está à beira da morte, há quantas rodadas resiste e se foi estabilizado (`src/state/vital-rules.ts`). As rolagens continuam na mesa.
- Falhar em CON morrendo mata na hora, e por isso pede uma confirmação. Falhar já estabilizado traz a beira da morte de volta. Medicina só vale depois de Primeiros Socorros.
- Quem está morrendo está inconsciente e não perde Sanidade, no app e no celular. Estabilizado, volta a poder perder: os testes continuam no lugar dos dez números, porque o risco de morte vem antes, e a perda vai pelo campo "Outro".
- Tirar a marca **Morto** devolve o investigador ao ponto em que estava, com as rodadas que resistiu.
- Há um coração só para a mesa: o de quem resistiu mais. Se alguém morre com outro ainda morrendo, o silêncio vem antes do coração seguinte.
- O coração é sintetizado e não tem slot nos sons do app: o ritmo dele é a regra. "Parar tudo" o cala até outro cair, e o Vácuo o suspende.

## Epílogo

- As regras ficam em `src/state/epilogue-rules.ts`. O app mostra só o que serve ao investigador escolhido, rola os dados que faltam ou aceita os da mesa, e nada vale antes de **Aplicar**.
- Uma perda no epílogo nunca traz surto: ela entra como correção do Guardião. Se a Sanidade chegar a 0, a insanidade é permanente.
- O app não conta os meses nem impede repetir um tratamento. A linha "Sem progresso também no mês seguinte" é um lembrete.
- Quando a insanidade indefinida termina, a Cicatriz Sonora some.
- Encerrar o capítulo vale para todos os vivos, também os ausentes: fecha o dia, termina a insanidade temporária e o surto pendente, e tira da beira da morte. A insanidade indefinida continua.
- O capítulo vai de um `chapter_closed` da Linha do tempo ao seguinte. É dali que saem o resumo e as marcas de "feito". Não dá para desfazer um epílogo; a ficha ainda corrige a Sanidade.

## Fones, VTT e Discord

- Detalhes da ponte e da sala: [ADR 0005](../adr/0005-local-network-services.pt-BR.md). Das duas saídas: [ADR 0001](../adr/0001-audio-engine-singleton.pt-BR.md).
- O VTT nunca cria um investigador sozinho: sem o clique em "Importar elenco do VTT", só liga atores aos que já existem.
- Um celular no assento tem prioridade sobre o navegador do Foundry, e os dois nunca tocam juntos.
- A pausa do Foundry só para o relógio da sessão, como o botão do Ao Vivo. O elenco nunca revive ninguém: só a condição da ficha, quando muda.
- Num encontro entre a ficha e o app, quem corrige a Sanidade é o Guardião, por **Importar / Sincronizar elenco** ou pelo selo da ficha. Ao conectar, só as perdas do dia e as insanidades se alinham.
- O Guardião sussurra qualquer efeito ou voz do Liber; os favoritos só ficam mais à mão. Essa janela não tem prévia: ela tocaria na mesa e entregaria o segredo.
- Um sussurro pedido pelo Foundry só toca se o jogador estiver ouvindo; nunca vai para a mesa.
- Os atalhos do módulo usam as teclas dos atalhos fora do app, para cada uma fazer o mesmo, responda quem responder.
- O combate no VTT só mexe no Medidor se o Guardião ligar a opção, e respeita o Vácuo.
- O jogador só muda o próprio investigador, e só com a sessão na tela. A mudança passa pelos mesmos stores dos botões do Guardião, que decide se ela é permitida (`whisper_players_edit`, ligado de fábrica). Quem está ausente hoje só lê e escreve cartas. Cada teste de INT ou CON feito no celular avisa o Guardião por alguns segundos.
- O celular mostra só o que o jogador já sabe na ficha dele, e o nome do surto que ele vai interpretar. Nunca o nome de um som, de outro investigador ou do que vem depois.
- Cada surto tem um efeito só dele na página do jogador, que passa quando o surto termina. O código da página numera os efeitos e não traz os nomes: quem o abre não descobre o que ainda pode acontecer.
- Uma carta do Guardião fica na página até a próxima, também para um celular que volta. Um link novo a apaga: quem tinha o antigo não é o destinatário.
- Sair da investigação fecha a sala dos fones, e os links antigos deixam de valer.
- O volume da transmissão não depende do volume geral. Prévias, música do menu e sons da interface vão para a chamada, como vão para a mesa.
- Com "Silenciar a mesa" ligado, a mesa volta a ouvir enquanto o bot reconecta ou enquanto o Discord o deixa mudo: silêncio em todo lugar pareceria defeito.
- Se a transmissão cai, o app tenta voltar por 1 minuto e depois avisa. Só entra sozinho ao abrir com a opção ligada.
- Depois de 1 s de silêncio, o app para de enviar pacotes, como o Discord pede, até o próximo som.
- Num palco, o bot pede a palavra; um moderador precisa aceitar. Até lá, a tela avisa que ele está mudo.
- O sinal do Discord no cabeçalho só informa: sair do canal fica em Configurações, longe de um clique perdido.

## Liber Azathoth

- O fade out de um som termina antes do eco de pedra, que se apaga sozinho depois.
- As chaves do Pexels e do Pixabay ficam no processo principal, cifradas pelo sistema (`safeStorage`), e nunca voltam à tela. Num Linux sem chaveiro, ficam em texto simples no banco local.
- O nivelamento só baixa o volume: um som mais baixo que o alvo fica como está.
- O tipo padrão ao importar continua "Música"; "Automático (detectar tipo)" é uma opção.
- Um número na busca casa com o começo da palavra: "192" acha "1920", e "20" não.
- A busca automática de capas manda à internet só palavras tiradas do título (e, para música, o artista e o álbum). `TENEBRISONA_COVER_SEARCH=off` a desliga; não há opção na tela. `OPENVERSE_TOKEN` é opcional: sem ele, o Openverse informa 10 buscas por dia. Se um site falha, os outros continuam.
- Fades, tom, filtro, pan e variação valem para um arquivo em um efeito do app; "Disparo repetido" e a redução do ambiente valem só na campanha.
- Um pacote importado não liga sozinho o ambiente do nível I.

## Tela inicial

- O eclipse, os selos e o letreiro da tela inicial são exceções do [DESIGN.pt-BR.md](../../DESIGN.pt-BR.md); o detector as aponta em `dist-react/`.
- A tela inicial não tem mais "Pronto para investigar" nem "Créditos e atalhos": os créditos e os atalhos ficam em Configurações, e "Continuar" só aparece com uma investigação para continuar.
- O fundo da tela inicial leva cerca de 11 ms por quadro numa Intel UHD 630 a 1600x900, o maior tamanho em que é desenhado; se a placa não acompanha, ele diminui sozinho (`draw-quality.ts`). A medida é do desenho anterior; o atual, com o olho novo, custa quase o mesmo num computador sem placa de vídeo, e ainda não foi medido na UHD 630.

- O app instalado procura uma versão nova uma vez, ao abrir, e só acende o selo da versão: sem janela, sem som e sem nada no Ao Vivo. O download começa com um clique, e o reinício com outro. Quem fecha o app sem reiniciar também recebe a versão nova.
- Reiniciar para atualizar fecha a janela pelo mesmo caminho do botão dela: a sessão é salva antes, e desistir de fechar também cancela a atualização.
- A cópia portátil e o macOS não se atualizam sozinhos: abrem a página de versões.

## Sons do app

- Os 31 sons do app são gravações, em `resources/audio/native/`, fora do Git ([README de lá](../../resources/audio/README.pt-BR.md)). Sem os arquivos, cada um volta ao sintetizador. Na perseguição, cada terreno tem as suas (`chase.pulse_loop.vehicle.ogg`), menos a fuga, que é a mesma em todos. A gravação sem terreno no nome é a de A pé. Se faltar a de um terreno, toca o sintetizador dele, e não a gravação de outro. Um arquivo do Guardião no slot toca em todos.
- Cada surto e cada choque de Sanidade tem 3 stings do app, e o Desmaio tem 5. Num surto, cada som do app tem um momento: só o começo, só depois ou qualquer um (`src/shared/app-stingers.ts` e `BOUT_SLOT_MOMENTS`). O que acontece uma vez, como a queda, só abre o surto. Num momento sem sting do Guardião, tocam os do app; um arquivo do Guardião no slot toca em todos. Eles se revezam com o som do slot enquanto o Guardião não põe os seus. O volume do slot vale para todos; desligar o slot desliga os stings do app.
- Nível III do Mito: só coração e uma ambiência de caverna, sem batidas industriais. A ambiência pode ser desligada em Efeitos Nativos.
- O pacote v4 passou nos três filtros do validador. 8 sons mudaram depois de ouvidos (`sanity.whispers_mid`, `madness.sensory_tinnitus`, `psychosomatic_disability_02`, `violence_02`, `flee_02`, `flee_03`, `hysteria_02` e `mania_02`) e só foram conferidos por medição.
- No celular de um jogador e no Foundry, o surto toca um sting do app ou a gravação do slot, cortada e com o fim suave. Os cinco sons mandados à mão também são gravações (`native/phone/`). O som sintetizado só toca sem os arquivos.
- A música de um surto (`src/audio/BoutMusic.ts`) toca no lugar da trilha, sem a deformação do surto; os efeitos sonoros continuam deformados. As músicas e os ambientes da mesa seguem em silêncio, também os que o Guardião inicia durante o surto, e voltam de onde estiverem. O volume e o silêncio do canal Música, o Modo Diálogo, a Sanidade do grupo e o Vácuo valem para ela.
- Com vários surtos, toca a música do mais novo que tem uma; quando ele acaba, a do outro continua de onde parou. Um arquivo que não abre dá lugar a outro do mesmo surto ou, sem outro, à trilha. "Parar a música do surto" vale só para os surtos daquele momento.
- A música do surto toca sempre na mesa, nunca no celular. Ela não entra no pacote de efeitos exportado: costuma ser uma música comercial, e o pacote é feito para passar a outras pessoas.

## Cópias de segurança e registro de falhas

- Cada cópia é o banco inteiro num arquivo só, em `backups/`, na pasta de dados. Leva investigações, biblioteca, configurações e as chaves coladas, que o Windows cifra para o usuário dele. Sons, capas e gravações não vão: restaurar não traz de volta um arquivo apagado, e um som sem arquivo aparece como sumido.
- Há uma por dia de uso. A primeira é feita ao abrir; ao fechar, a do que foi feito toma o lugar dela. Ficam as dos últimos 10 dias de uso, 5 de antes de excluir uma investigação e 3 de antes de restaurar. As que o Guardião pede nunca são apagadas pelo app.
- Sem a cópia, a exclusão de uma investigação não acontece. Já a cópia do dia que falha não impede o app de abrir: Configurações avisa.
- A pasta em outro disco fica em `backups.json`, fora do banco, para valer mesmo com o banco quebrado. O app cria nela uma pasta própria, e não a recria se sumir: seria um disco desconectado. Ela se atualiza na próxima vez.
- Restaurar troca tudo, e não uma investigação só. O app confere a cópia, fecha pelo caminho de sempre e faz a troca na abertura seguinte, antes de o banco abrir. O banco de antes vira uma cópia ou, se estiver danificado, fica ao lado com `damaged` no nome.
- O registro de falhas fica em `logs/`, em dois arquivos de até cerca de 1 MB, sem o nome do usuário no caminho da pasta. Nada é enviado: o Guardião copia e cola.
- A tela fica ligada enquanto o Ao Vivo está ligado, também em pausa e com o menu na tela.
- Um download de link para depois de 30 minutos ou quando o Guardião cancela. O que já veio fica em `downloads/`, para o `yt-dlp` continuar dali.
