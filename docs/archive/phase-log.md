# Diário das fases

O que cada fase entregou até 26/12/2026, como foi anotado na época. Não é atualizado: o estado de agora está em [status.md](../status.pt-BR.md).

## Fase 1 (defeitos críticos)

- [x] 1. Timeline com o horário real de cada evento
- [x] 2. Timeline salva ao fechar o app, com nova tentativa quando um lote falha
- [x] 3. Efeitos: limite de 10 min, cache de 256 MB e decodificação antecipada (60 s: de ~150 para ~10 ms por disparo; 300 s: de ~800 para ~9 ms)
- [x] 4. Limitador na saída (soma de 2,49 sai em 0,80), volume geral e volume por loop
- [x] 5. Banco: cópia `tenebrisona.db.vN.bak` antes de migrar; banco ilegível ou migração com falha aparecem na tela
- [x] 6. Saída só pelos botões, instância única, sem duplicados, confirmação ao remover, Spotify legado removido, fundo parado sob os módulos
- [x] 7. CI em Linux e Windows (`.github/workflows/ci.yml`), `README.md` e `CLAUDE.md`

## Fase 2 (investigadores)

- [x] Migração 9: perícia Mythos, início e perda do dia e fase da insanidade, com teste a partir das versões 5 a 8
- [x] Cada mudança é salva na hora, com nova tentativa; salvar um investigador que não existe dá erro
- [x] Confirmação ao excluir

## Fase 3 (tela de sessão)

- [x] Preparo (investigadores, sons, tensão, voz) e Ao Vivo em uma tela, com atalhos `1`–`9`, `Q` `W` `E` e `V`
- [x] Sanidade salva; som limpo ao sair da sessão; um só microfone; qualquer nível encerra o Vácuo (`e2e/session.e2e.mjs`)

## Fase 4 (linha do tempo)

- [x] Aba no Preparo: eventos por sessão, filtros, ritmo de tensão e exportação em Markdown e JSON (canal `session:export`)

## Fase 5 (módulos)

- [x] Mythos Meter (2.3), surtos e cicatriz (2.4), Sanidade (2.2) e Forçar a Rolagem (2.5), com sons gerados pelo app (`e2e/horror.e2e.mjs`)
- [x] Modulador de Voz (2.1): tom, borbulho, eco estéreo e ajustes. Um nivelador traz a fala de um microfone fraco (-40 dB) para cerca de -18 LUFS nas vozes do app (era -42 no Profundo); a aba Voz tem volume próprio e medidor
- [x] BPM e tom (1.2): automáticos ao importar, com correção à mão e sugestão de músicas que combinam no Preparo
- [x] Playlists e Sequenciador de Cenas (1.3), com migração 10 (`e2e/scenes.e2e.mjs`)

## Fase 6 (interface e revisão)

- [x] Contrato visual em `PRODUCT.md` e `DESIGN.md`, com tokens e Source Sans 3 (`868ebfe`)
- [x] As cinco telas refeitas e conferidas em 800x600 e 1280x720; Ao Vivo com lugares fixos (`e2e/cockpit.e2e.mjs`)
- [x] E2E que travava: com a janela oculta e em silêncio, o Chromium dispara timers uma vez por minuto. Atrasava também as cenas; corrigido em `3bfc3bf`
- [x] A noite inteira de um Guardião só pela interface, do banco vazio ao app reaberto (`e2e/flow.e2e.mjs`)
- [x] Revisões de bugs, áudio, regras e interface, com os achados corrigidos (`wt/fix-audio`, `wt/fix-ui`)
- [x] Desempenho medido no Ao Vivo cheio: uma tecla de efeito renderiza 80 componentes (eram 194) e um passo do volume geral, 4 (eram 95); fechar o microfone libera a cadeia de voz (1,75 MB por vez)
- [x] `dist:win` gera o instalador e a versão portátil. O app empacotado (`win-unpacked`) abriu, gravou, releu o banco e tocou um som
- [ ] Instalar e fazer o teste manual abaixo

`node e2e/screens.mjs <pasta>` captura todas as telas. `TENEBRISONA_PORT` permite rodar duas cópias do projeto.

## Fase 7 (áudio e Liber)

- [x] Medidor do Mythos: cada nível declara as suas camadas; as outras somem em 3 s e são destruídas. Medido camada a camada no app, em sequência e em trocas a cada 80 ms: zero fora do nível (`e2e/horror.e2e.mjs`)
- [x] Migrações 11 a 14 e IPC de efeitos nativos, vozes próprias e arquivos da biblioteca
- [x] Aba Criador de Vozes no Liber: criar, copiar, gravar 5 s e ouvir a voz mudar, com nivelamento por LUFS e controles rápidos na sessão (`e2e/voice-studio.e2e.mjs`). Falta conferir de ouvido e com microfone real
- [x] Aba Efeitos Nativos no Liber: os sons do app aceitam ajustes, arquivo próprio ou pacote com `manifest.json`, e a sessão muda na hora (`e2e/native-sounds.e2e.mjs`)
- [x] Loops sem emenda audível na medição: a maior queda em 5 ms foi do silêncio total para no máximo 1,6 dB. Depois do aquecimento, 300 inícios somam de 0,1 a 4,9 MB; antes, de 15 a 29 MB (`e2e/loops.e2e.mjs`)
- [x] Página compilada, como no app instalado, testada com áudio, bloqueio de scripts e permissões (`e2e/installed.e2e.mjs`)
- [x] Produto `Tenebrisona` 0.1.0: na primeira abertura, copia e confere os dados de `tenebrisona-app`, sem alterar a pasta antiga (`e2e/upgrade.e2e.mjs`)
- [x] O editor mostra a onda de arquivos longos e abre os que não declaram a duração (`e2e/waveform.e2e.mjs`)
- [x] A prévia do editor de um arquivo com mais de 10 min emenda o loop como a sessão, sem baixar o som (`e2e/loops.e2e.mjs`)
- [x] A onda de um MP3 de 3 h fica pronta em cerca de 13 s (eram 82 s, na mesma máquina ocupada), com picos idênticos (`e2e/waveform.e2e.mjs`). Os outros formatos comprimidos ainda são lidos um pacote por vez
- [x] Arquivos movidos: selo, aviso e religação por arquivo ou pasta, sem perder ajustes; opção de copiar o que se importa (`e2e/relink.e2e.mjs`)
- [x] O ambiente baixa 9 dB (ajustável) quando o Guardião fala, sem oscilar com o retorno simulado das caixas nem confundir com fala a música que volta do Vácuo, do Forçar a Rolagem ou de um surto (`e2e/ducking.e2e.mjs`). Limite conhecido: com o microfone muito perto das caixas (retorno de -25 dB ou mais), os passos da paranoia ainda passam por fala
- [x] Pausa da sessão no Ao Vivo; os tempos por nível descontam as pausas e o tempo fora do Ao Vivo
- [x] Desfazer a última perda de Sanidade, com o surto e o som dela, pelo botão ou Ctrl+Z (`e2e/undo.e2e.mjs`)
- [x] Atalhos de uma tecla podem pedir Alt ou ser desligados em Configurações (WCAG 2.1.4, `e2e/shortcuts.e2e.mjs`)
- [x] Auditoria da mecânica: desfazer devolve a música em 1,5 s, um surto não se repete ao desmarcar "Morto", e "O som segue" fica salvo
- [x] Auditoria da Onda 4 (núcleo de áudio, mecânica, voz e BPM, interface, testes): nenhum P0; o único P1, a música distorcida depois de desfazer uma perda, está corrigido, assim como os P2
- [x] Vozes salvas ao fechar o app, e uma voz danificada no banco não esconde as outras
- [x] Sem o menu do Alt, que recarregava o app sem salvar
- [x] Nomes no Ao Vivo inteiros ou com o texto completo na dica, cabeçalho do Preparo alinhado e numeral em todo pico da linha do tempo
- [x] O Liber abre em menos de 1 s com 2.000 sons (`e2e/library.e2e.mjs`), o editor corrige o BPM com ½ e ×2, e um loop que falha avisa em qualquer aba da sessão

## Fase 8 (tela inicial, idioma e testes)

- [x] Tela inicial com abertura cinematográfica, eclipse com olho, medalhões de latão e obsidiana, e cantos: versão e novidades, continuar a última investigação, música e tradução. Conferida em 800x600, 1280x720 e 1920x1080, nos dois idiomas (`e2e/home.e2e.mjs`)
- [x] Português e inglês em todo o app, nos diálogos do sistema e na exportação; a troca é imediata. Um teste garante as mesmas chaves e parâmetros nos dois (`src/shared/i18n/`)
- [x] Música do menu em loop, com volume próprio. Silêncio exato no Liber, na sessão e com uma investigação aberta atrás do menu (`e2e/menu-music.e2e.mjs`). O arquivo não está no Git: `resources/audio/README.md`
- [x] Sair pelo menu salva antes de fechar; links externos só os da lista de `src/shared/external-links.ts`
- [x] Suítes E2E em paralelo com `npm run e2e` (`e2e/run-parallel.mjs`): números em [devops.md](../devops.pt-BR.md)

## Fase 9 (áudio psicológico e Liber)

- [x] Forçar a Rolagem: a tensão enche a sala desde o primeiro segundo, e sucesso e falha têm o mesmo volume percebido, com som do app ou arquivo. Níveis I a III do Mythos crescem com folga antes do limitador e baixam quando o Guardião fala (`e2e/horror.e2e.mjs`, `e2e/ducking.e2e.mjs`)
- [x] Os sons dos efeitos não aparecem mais na campanha: Biblioteca, Soundboard, playlists, cenas e sugestões (`e2e/native-isolation.e2e.mjs`). A migração 15 separa os que já existiam, menos os que estão em playlist ou cena e os que têm marcador
- [x] Cada perda de Sanidade tem o seu choque (abalo ou trauma) e uma tensão enquanto há decisão pendente. Os 10 surtos deformam a trilha e repetem golpes sorteados até o Guardião encerrar (`e2e/psychological.e2e.mjs`)
- [x] Aba Efeitos Psicológicos no Liber: vários arquivos por surto e por choque, intervalo, deformação e prévia
- [x] Capas: do próprio arquivo, da pasta ou da internet (Openverse e Wikimedia Commons), com busca, envio e remoção no editor (`e2e/covers.e2e.mjs`)
- [x] Seção "Som" no editor: fades, tom, filtro, pan, variação por disparo e disparo repetido, também nos arquivos dos efeitos (`e2e/sound-shaping.e2e.mjs`)
- [x] Voz "Rádio 1920" e comparação "Voz limpa / Modulada" no teste gravado, com a tecla `C` (`e2e/voice-studio.e2e.mjs`)

## Fase 10 (acabamento)

- [x] A abertura começa sem nada na tela: console, cantos e título não aparecem antes da hora, na versão inteira e na rápida (`e2e/home.e2e.mjs`)
- [x] O console vai do menu para a barra e volta sem salto, sem selo aceso debaixo do cursor parado e sem anel de foco para quem usa o mouse; o olho só segue o que foi apontado (`e2e/console.e2e.mjs`)
- [x] Telas internas com o acabamento da tela inicial: placas na barra de baixo, filetes, abas de índice e controles com luz e sombra discretas. O painel do Ao Vivo não mudou: nas capturas de 800x600, 1280x720 e 1920x1080, só o fio de luz de 1 px na moldura é novo
- [x] Sons da interface também em abas, segmentos, voltar e modais
- [x] Voltar ao menu não redesenha mais a sombra do letreiro: a pior parada caiu de cerca de 760 para 110 ms, a 1600x900, num Linux sem placa de vídeo (`e2e/console.e2e.mjs`)
- [x] Troca entre o menu e os módulos revista quadro a quadro: o arco do console se apaga sem engrossar, "Sair" não pisca, e placas e cantos não surgem mais de uma vez. O eclipse para durante a troca, e o letreiro não é mais recriado. No mesmo Linux, a ida passou de cerca de 30 para 65 quadros em 1,3 s, e a volta, de 13 para 23. Falta conferir a fluidez no Windows
- [x] Os quatro selos do menu têm o mesmo aro, e o olho da abertura abre as duas pálpebras por igual
- [x] Constelação ligando os selos do console, com a luz do selo apontado (`constellation.ts`, `console-constellation.tsx`, `e2e/console.e2e.mjs`). Entrou no lugar do trilho de astrolábio. A bola fica toda preta até o olho abrir

## Fase 11 (dívida técnica)

- [x] Emendas de loops longos sem buraco: 12 ciclos seguidos com zero quedas, em três rodadas, com MP3 de mais de 10 min iniciado no meio e Ogg logo depois de um MP3 longo (`e2e/long-loops.e2e.mjs`). Havia três causas: a contagem de amostras vinha do relógio, a passagem começava antes de o elemento estar pronto, e uma única leitura do relógio, errada em até 11 ms, virava silêncio na emenda. Na medição da última, 0 de 320 emendas falharam; antes, 3 de 176
- [x] O corte de um MP3 com mais de 10 min começa, na sessão, no ponto exato do editor (`e2e/long-loops.e2e.mjs`)
- [x] Lista do Liber pelo teclado: Page Down anda a altura do painel, e o foco não se perde nas linhas fora da vista (`e2e/library.e2e.mjs`)
- [x] A janela não rola mais inteira quando o foco vai a um controle do fim da tela (`e2e/console.e2e.mjs`)

## Fase 12 (Grimório v2)

- [x] Migração 16: ficha do som (favorito, notas, época, intensidade, artista, álbum e campos de cada tipo), fim da introdução, variação de posição, LUFS medido, coleções e dados das vozes. Testada a partir da versão 15, com as linhas antigas intactas
- [x] Capas: a consulta sai do título limpo e traduzido, sem termos técnicos. Fontes: Openverse, Wikimedia Commons, museus de acervo livre, MusicBrainz com Cover Art Archive (músicas) e, com chave própria, Pexels e Pixabay. Uma imagem recusada não derruba a fonte. Estilo, clima 1920, "Mais resultados", arrastar, colar e crédito; a troca só fica ao salvar (`e2e/covers.e2e.mjs`)
- [x] Busca da biblioteca por relevância em título, tags, notas, ficha, andamento e tom, com sinônimos em português e inglês; filtros, ordenação e `Ctrl+F`. A navegação da lista pelo teclado continua (`e2e/library.e2e.mjs`)
- [x] Título e ficha no editor, prévia na linha, seleção com `Shift`, mudanças em lote e coleções (`e2e/grimoire.e2e.mjs`)
- [x] Importação que detecta o tipo e lê os dados do arquivo; link pelo `yt-dlp` do computador
- [x] Nivelamento por LUFS, introdução que não se repete no loop e cinco acústicas prontas
- [x] Efeitos Psicológicos com uma música de fundo de teste e a trilha em cada limiar; Pacote v2 com áudios, surtos e vozes; ficha e exportação de vozes

## Fase 13 (Mesa Conectada)

- [x] Saída da mesa e fone do Guardião em aparelhos diferentes, com um só `AudioContext`: volumes separados, a própria voz fora do fone, teste das saídas e volta ao padrão quando um aparelho some (`src/audio/audio-devices.ts`)
- [x] Escolha do microfone
- [x] Migração 17: o ator do VTT ligado a cada investigador (`external_id`)
- [x] Ponte para VTT em `127.0.0.1`, por WebSocket e HTTP, e módulo para o Foundry (CoC7) gravado pelo app. Sanidade, INT, surto, rolagem forçada, nível, Vácuo, combate e cenas entram pelos stores de sempre, com Ctrl+Z (`e2e/vtt.e2e.mjs`)
- [x] Fones da Mesa: QR Code, link por investigador, surtos privados com volta imediata para a mesa e sussurros à mão (`e2e/whispers.e2e.mjs`, com o celular em outro processo)
- [x] Fones com a tela apagada: a página segue acordada, sai do assento se o celular a congelar e mostra "Sinal fraco" na ficha. Medido no Chromium com a janela escondida; falta num Android e num iPhone de verdade
- [x] Nada se move no Ao Vivo quando um VTT ou um celular entra ou sai, em 800x600 e 1280x720

## Fase 14 (investigações, cenas e Ao Vivo v2)

- [x] Migração 18: época, coleção, repertório, vozes e última abertura de cada investigação; presença do investigador; cenas de dois tipos e o que aparece no Ao Vivo. Testada a partir da versão 17
- [x] Cena Contínua: até 12 camadas, faixa ou playlist e stings sorteados, com transição de 0,5 a 8 s. Trocar de cena só muda o que é diferente, e o volume de cada camada multiplica o do som, que fica como está no Liber
- [x] Repertório: o Ao Vivo mostra os sons escolhidos, os da coleção ou a biblioteca inteira; cenas, playlists e vozes também se escolhem. `F1` a `F9` e `1` a `9` seguem essa ordem (`e2e/loadout.e2e.mjs`)
- [x] Investigador ausente fica fora do Ao Vivo, da média, dos surtos, do choque e do fim do dia
- [x] Dossiê com notas salvas enquanto se escreve, resumo do que está pronto e cópia de uma investigação sem as pessoas nem a linha do tempo
- [x] Ao Vivo em três estações, com o que toca num lugar fixo, perda de 1 a 10 em um clique e voz só quando a investigação usa (`e2e/cockpit.e2e.mjs`, 800x600, 1280x720 e 1920x1080)

## Fase 15 (capas nos botões e polimento)

- [x] Capa do som no fundo dos botões de efeitos, falas, loops, playlists e cenas, no Preparo e no Ao Vivo, e no título das fichas de cenas e playlists. A regra está em `button-cover.ts` e o contrato visual em `DESIGN.md`
- [x] Medido no app em 800x600, 1280x720 e 1920x1080, com capas brancas e listradas: contraste mínimo de 4,7:1 (parado, sob o cursor e tocando), nenhum botão muda de tamanho e nada rola (`e2e/button-covers.e2e.mjs`)
- [x] Ao Vivo em 800x600: nomes de loops legíveis, "Agora no palco" sem texto espremido e as bordas do Palco sonoro alinhadas
- [x] Preparo: filtros em menos linhas, para sobrar altura aos sons; fichas de playlist com a faixa legível
- [x] Investigações, Liber e Configurações: badges e nomes de jogadores inteiros, barra de importação mais baixa e Configurações em três colunas a partir de 1600 px
- [x] `e2e/screens.mjs` captura todos os estados nos três tamanhos, com capas de exemplo

## Fase 16 (cenas que seguem o Mythos Meter)

- [x] Migração 19, só com `ALTER TABLE` e a tabela nova `scene_music_stems`: níveis de cada camada e sting, stems da trilha e as duas opções da cena. As cenas antigas seguem em todos os níveis, testada a partir da versão 18
- [x] Trilha em camadas: até 8 músicas que começam na mesma amostra. Mudar de nível só abre e fecha o volume de cada uma, sem reiniciar nada. As regras estão em `src/state/continuous-scene.ts`, e o relógio comum em `src/audio/StemClock.ts`
- [x] Ambiências e stings por nível; opção de stings mais frequentes nos Níveis II e III e de trocar o drone e o coração do app pela cena, em 3 s. O Vácuo não muda
- [x] Medido na saída do app, com `Q`, `W`, `E`, `V` e `Q`: só soam os sons do nível, e os stems ficam a no máximo 4 ms (a resolução da medida) uns dos outros, também com arquivos de mais de 10 min (`e2e/scenes.e2e.mjs`)
- [x] Teclas `I` `II` `III` em cada linha do formulário, níveis na ficha e "Testar nível" no Preparo. Nenhum botão novo no Ao Vivo

## Fase 17 (início instantâneo, acústica e conexões)

- [x] MP3 e AAC longos com corte começam na hora: a tabela do arquivo fica em `userData/seek-indexes/` (até 33 KB para 3 h) e só é refeita se o tamanho ou a data do arquivo mudar. Num MP3 de 3 h, abrir levou de 0,2 a 0,8 s na primeira vez e de 3 a 9 ms (mediana) nas seguintes, no mesmo ponto do editor com margem de 20 ms. Os sons das cenas, das playlists e do repertório são preparados ao abrir a investigação (`e2e/long-loops.e2e.mjs`)
- [x] Migração 20: "Eco de pedra" e "Aparelho antigo" em cada som, e "Rádio antigo" em cada voz. Desligados, não criam nada. Medido no app: o eco fica 15 dB abaixo do som 0,1 s depois do fim, 36 dB em 1 s, e some em 2,2 s; o aparelho põe a segunda harmônica a -38 dB e o ruído do disco a -80 dB em 3 kHz, com silêncio total quando o som acaba (`e2e/sound-shaping.e2e.mjs`)
- [x] "Cripta Abafada" e "Submerso em R'lyeh" têm reverberação, e "Gramofone 1925" tem válvula, flutuação e chiado. Um som salvo com uma delas antes continua como estava, e o editor o mostra como personalizado
- [x] A cópia da voz "Rádio 1920" soa como a original: -15,00 contra -15,09 LUFS, com a mesma faixa e o mesmo chiado, e o rádio combina com qualquer outra voz (`e2e/voice-studio.e2e.mjs`)
- [x] Variação de tom, volume e posição também em efeitos e falas dentro de playlists; introdução tocada uma vez só em arquivos usados nos efeitos do app
- [x] Fones da Mesa: o celular toca os stings gravados do app, e cada arquivo com a velocidade, o filtro, a posição, os fades e a acústica que tem na mesa. "Parar tudo" aparece quando só um sussurro toca, e cala os fones (`e2e/whispers.e2e.mjs`)
- [x] Foundry: rolagens forçadas combinadas, opostas, em grupo e do CoC7 7; "Importar elenco do VTT" nos investigadores do Preparo, sempre com confirmação; surtos privados e sussurros no navegador dos donos do ator, quando não há celular no assento (`e2e/vtt.e2e.mjs`, `e2e/online-whispers.e2e.mjs`, com um Foundry simulado)
- [x] Capas: `User-Agent` com o nome e a versão do app, e o `Retry-After` de cada fonte respeitado, até 24 h
- [x] Reabrir logo depois de fechar: a trava de instância, a pasta de dados e o banco são tentados de novo depois de 50, 150 e 350 ms

## Fase 18 (transições musicais no compasso e no tom)

- [x] Migração 21: `playlists.crossfade_ms` (3 s por padrão, de 0 a 10 s), também na cópia da investigação
- [x] A música nova entra no compasso da que toca, ou no tempo quando o compasso está longe, em no máximo 1,25 s, e as duas se cruzam com a mesma potência. O plano é puro, em `src/audio/music-transition-plan.ts`
- [x] Tons que não combinam: um filtro fecha a música que sai antes de a outra se abrir. Andamentos a menos de 4% se igualam durante a troca
- [x] Playlists: a próxima faixa entra antes do fim da atual, nos compassos inteiros mais próximos do tempo escolhido
- [x] Cortes de emergência em 30 a 50 ms, também enquanto a música nova espera o compasso e no meio da troca: "Parar tudo", o botão de parar o som e sair da sessão
- [x] Preparo > Playlists: selo de como cada par de faixas se encontra, "Ordenar por harmonia" e "Transição entre faixas". Nenhum botão novo no Ao Vivo
- [x] Som medido no app (`e2e/music-transitions.e2e.mjs`): entrada a menos de 1 ms do tempo, volume que varia menos de 0,2 dB e agudos dos dois tons nunca juntos (-41 dB)

## Fase 19 (Maestro de Perseguição)

- [x] Regras em `src/state/chase-rules.ts`: papel, distância de 1 a 5, terreno, rodada, obstáculos e desfechos, sem tela nem som
- [x] Migração 22: terreno e música da perseguição de cada investigação, testada a partir da versão 21
- [x] `ChaseAudio`: pulso, perseguidor e quatro golpes sintetizados, por terreno. Medido no app: o som cresce de longe para perto, e nada sobra depois de "Parar tudo" (`e2e/chase.e2e.mjs`)
- [x] Seis efeitos novos em Efeitos Nativos, que aceitam arquivo próprio; o pulso e o perseguidor aceleram o arquivo de 0,94 a 1,10
- [x] Abas "Tensão" e "Perseguição" no Ao Vivo, com atalhos `P` `A` `D` `T` `G`; nada se move em 800x600, 1280x720 e 1920x1080 (`e2e/cockpit.e2e.mjs`)
- [x] Linha do tempo, exportação e VTT (`chase.*`, com exemplos de macro para o Foundry)

## Fase 20 (defeitos que ainda estavam abertos)

- [x] Ao mudar a distância da perseguição, o pulso muda de andamento na batida seguinte. Antes, as batidas já agendadas o atrasavam em até 1,5 s
- [x] Som longo (mais de 10 min) tocado no editor sem estalo entre os pedaços quando o arquivo e a saída têm taxas diferentes, como 48 e 44,1 kHz. Eram buracos de uma amostra, que chegavam ao volume máximo
- [x] Criador de Vozes: o "C" solto virou uma tecla com o que ela faz, aparece em Configurações > Atalhos e obedece ao modo escolhido ali, até "Desligados"
- [x] Um MP3 ou AAC longo é preparado logo depois de importado, e não só ao abrir a investigação
- [x] Migração 23: `assets.first_sound_ms`, onde acaba o silêncio do começo do arquivo. A análise o mede, e os compassos são contados dali. Um corte feito depois desse ponto vale mais
- [x] Reabrir logo depois de fechar: a espera pela trava e pela pasta passou de 0,55 para 2,45 s. A do banco não mudou
- [x] `loops`, `long-loops` e `waveform` passam no Linux. As duas primeiras supunham uma saída de 48 kHz, e a do contêiner é de 44,1; a terceira precisava de um codificador AAC, que agora vem do `ffmpeg`

## Fase 21 (som em movimento 3D)

- [x] Seis caminhos em `src/shared/spatial.ts`, só matemática: atravessar pelas costas, rondar, aproximar pela nuca, fugir para o escuro, sobre o teto e pelos cantos. Com a distância, o ar tira os agudos
- [x] Migração 24: caminho, alcance e velocidade em cada som, caminho dos golpes em cada surto e stings espalhados em cada Cena Contínua. O Pacote de Sistema leva os do som e do surto
- [x] `src/audio/spatial-dsp.ts`: um `PannerNode` HRTF por som, que só existe com um caminho escolhido. O caminho inteiro é agendado no relógio do áudio, sem timer; um loop é movido por uma tabela que se repete
- [x] Os 10 surtos têm um caminho próprio no automático (desmaio e sintoma psicossomático ficam fixos). Um arquivo com caminho próprio fica com o dele
- [x] Perseguição: para quem foge, o perseguidor vem de 4,5 m atrás até 0,42 m da nuca, e de cima no terreno cósmico
- [x] Fones da Mesa e Foundry: o mesmo caminho e o mesmo lado da mesa. O celular recebe só números, nunca o nome do caminho
- [x] Medido no app, em cada ouvido (`e2e/sound-shaping.e2e.mjs`): pelas costas, a diferença entre os ouvidos vai de +11 a -12 dB; pela nuca, o som sobe 12 dB e os agudos, 14 dB. Um som fixo não cria nenhum `PannerNode`

## Fase 22 (Submix e Modo Diálogo)

- [x] `src/audio/Submix.ts`: uma entrada de volume para a música, uma para o ambiente e uma para os efeitos, antes dos barramentos. Sanidade, surtos, Vácuo, perseguição e a voz do Guardião continuam depois, sobre todas
- [x] Regras em `src/state/submix-rules.ts`. Rampas: 20 ms no controle deslizante, 250 ms ao silenciar, 450 ms ao entrar no Modo Diálogo e 600 ms ao sair
- [x] Volumes salvos (`music_volume`, `ambience_volume`, `sfx_volume`), sem migração
- [x] Modo Diálogo em um clique ou pela tecla `L`, no Preparo e no Ao Vivo: só a música cai 15 dB
- [x] Medido na saída do app durante uma Cena Contínua: cada canal some sem mexer nos outros (margem de 1 dB), e os volumes voltam ao reabrir (`e2e/submix.e2e.mjs`). Nada se move em 800x600, 1024x768, 1280x720 e 1920x1080 (`e2e/cockpit.e2e.mjs`)

## Fase 23 (anel de andamento)

- [x] `AssetPlayer.getProgress(id)` e `AssetPreview.getProgress(id)`: de 0 a 1, lidos a cada quadro, sem avisar ninguém. Cada fonte de áudio diz o trecho que toca (`ReadPosition.range`), também quando a biblioteca não sabe a duração do arquivo
- [x] `PlaybackRing` em efeitos, falas, loops, playlists e na prévia da linha do Liber. Um só `requestAnimationFrame` move todos, sem renderizar o React, e para quando não há anel à vista
- [x] Nada muda de lugar nem de tamanho em 800x600, 1280x720 e 1920x1080 (`e2e/cockpit.e2e.mjs`)
- Limite conhecido: numa playlist de uma vez só com transição, o anel da última faixa se completa no ponto em que a próxima entraria, e a música ainda toca o tempo da transição

## Fase 24 (transmissão direta no Discord)

- [x] Um bot do Guardião entra no canal de voz e toca a soma do app em estéreo, Opus de 48 kHz e 128 kbps, sem cabo virtual. Nada é compilado na instalação ([ADR 0006](../adr/0006-discord-voice-bot.pt-BR.md))
- [x] Token cifrado pelo sistema, que nunca volta à tela. Bot com duas permissões (Conectar e Falar) e nenhuma intent privilegiada
- [x] Configurações > Transmissão direta no Discord: token, convite, servidor, canal, volume próprio, voz ao vivo (desligada de início), silenciar a mesa durante a transmissão e entrar sozinho ao abrir (desligado de início)
- [x] Sinal no cabeçalho do Preparo e aviso na sessão quando a transmissão cai. No Ao Vivo, nada se move
- [x] Medido no app contra um Discord falso local (`e2e/discord.e2e.mjs`): os dois lados chegam separados, um pacote a cada 20 ms, a voz ao vivo só entra quando ligada, a mesa volta quando a conexão cai e o bot sai ao fechar o app

## Fase 25 (Foundry e CoC7 9.2 a fundo)

- [x] Mythos lido de `system.value` e pelos itens da ficha, sem perda falsa quando o máximo cai; surto direto em qualquer fase; rolagem forçada com botões do Guardião, fumble, dificuldade impossível e um só aviso por rolagem; espera pelos dados do Dice So Nice; consultas registradas no `init`
- [x] Carta de Sanidade (INT, surto com tipo e rodadas, fim), condições da ficha, fim do dia e morte
- [x] Perseguição do CoC7: começo, distância, obstáculos e fim, com ajuste no módulo e no app (`vttAutoChase`)
- [x] Mapa que toca uma Cena, `@Tenebrisona[...]` em Journals e chat, painel do Guardião e pausa opcional
- [x] Versão do módulo na conexão, aviso de módulo antigo e pasta padrão do Foundry ao exportar
- [x] `e2e/foundry-module.e2e.mjs`: o módulo exportado, num navegador de verdade com um Foundry simulado, contra o app
- [x] Dois combates ao mesmo tempo não prendem mais o Mythos Meter no nível 2
