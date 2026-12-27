# Status

**Branch:** `main`, com o anel de andamento (#39), a transmissão direta no Discord (#38) e a integração profunda do Foundry e do CoC7 9.2 (#40).

**Casa oficial:** [Tenebrisona/tenebrisona-app](https://github.com/Tenebrisona/tenebrisona-app), público, sob Apache-2.0. Site: [tenebrisona.com](https://tenebrisona.com), ainda sem página publicada em 26/12/2026. Falta publicar a primeira release.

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
- [x] Suítes E2E em paralelo com `npm run e2e` (`e2e/run-parallel.mjs`): números em [devops.md](devops.md)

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

- [x] Um bot do Guardião entra no canal de voz e toca a soma do app em estéreo, Opus de 48 kHz e 128 kbps, sem cabo virtual. Nada é compilado na instalação ([ADR 0006](adr/0006-discord-voice-bot.md))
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

## Decisões

- O volume da transmissão não depende do volume geral. Prévias, música do menu e sons da interface vão para a chamada, como vão para a mesa.
- Com "Silenciar a mesa" ligado, a mesa volta a ouvir enquanto o bot reconecta ou enquanto o Discord o deixa mudo: silêncio em todo lugar pareceria defeito.
- Se a transmissão cai, o app tenta voltar por 1 minuto e depois avisa. Só entra sozinho ao abrir com a opção ligada.
- Depois de 1 s de silêncio, o app para de enviar pacotes, como o Discord pede, até o próximo som.
- Num palco, o bot pede a palavra; um moderador precisa aceitar. Até lá, a tela avisa que ele está mudo.
- O sinal do Discord no cabeçalho só informa: sair do canal fica em Configurações, longe de um clique perdido.

- Um canal silenciado e o Modo Diálogo nunca são salvos: acabam ao encerrar a investigação ou abrir outra. Ir ao menu ou ao Liber no meio da noite os mantém.
- Tudo o que toca numa playlist é música para o Submix, também um ambiente. Um efeito ou uma fala dentro dela segue o canal do seu tipo.
- As falas gravadas não têm canal no Submix. As prévias do Liber e do Preparo também não passam por ele: soam como o arquivo é.
- Um efeito silenciado não baixa a música, mesmo com "Baixar música ao tocar".
- O som em movimento vira mono antes de se mover: um ponto no ar não tem lados. Um ambiente estéreo perde a largura.
- O navegador lê as medidas dos ouvidos (cerca de 0,2 s) quando o primeiro som em movimento é preparado. Como os surtos se movem no automático, isso acontece ao abrir o app.
- A espera por essas medidas usa um canto mudo do próprio `AudioContext`. Com um `OfflineAudioContext`, o Chromium congelava a página de vez em quando ao recarregá-la (1 em 157 recargas; depois da troca, 0 em 660).
- Com movimento, "Lado" escolhe só de que lado o som vem; no centro, o lado é sorteado a cada disparo.
- Num slot que precisa ficar baixo, como o zumbido, o movimento baixa o som em 6 dB, porque um ouvido pode levantar os agudos.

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
- No fim de uma perseguição, só volta a música que ela tirou. Se o Guardião trocou de cena ou de música no meio, a escolha dele fica; um ambiente que ele parou continua parado.
- Uma playlist volta na faixa em que estava, do começo dela. Os stems de uma cena também: voltam juntos, do começo, no nível de agora.
- "Capturados" e "Escaparam" encerram o Vácuo, também quando vêm do VTT: sem isso, o golpe não seria ouvido.
- Em 800x600, os quatro botões de ação da perseguição ficam empilhados ao lado dos degraus, porque lado a lado o texto não caberia.

- Detalhes da ponte e da sala: `docs/adr/0005-local-network-services.md`. Das duas saídas: `docs/adr/0001-audio-engine-singleton.md`.
- O VTT nunca cria um investigador sozinho: sem o clique em "Importar elenco do VTT", só liga atores aos que já existem.
- Um celular no assento tem prioridade sobre o navegador do Foundry, e os dois nunca tocam juntos.
- O fade out de um som termina antes do eco de pedra, que se apaga sozinho depois.
- Um surto que vem do Foundry vale em qualquer fase e traz a insanidade que faltava, sem mexer na Sanidade. Desfazer uma perda não desfaz um surto que não dependia dela. Quem perdeu toda a Sanidade não tem surto.
- A pausa do Foundry só para o relógio da sessão, como o botão do Ao Vivo. O elenco nunca revive ninguém: só a condição da ficha, quando muda.
- O combate no VTT só mexe no Medidor se o Guardião ligar a opção, e respeita o Vácuo.
- Sair da investigação fecha a sala dos fones, e os links antigos deixam de valer.
- Encerrar o dia não conta para quem está ausente: a perda do dia dele continua até a próxima sessão em que ele joga.
- Uma investigação nova sem coleção mostra a biblioteca inteira no Ao Vivo. Ligar uma coleção passa a mostrar só ela, a não ser que já haja um repertório escolhido.
- Uma cena de tipo contínuo por vez; uma sequência roda por cima dela, e `Esc` encerra a sequência primeiro.

- As chaves do Pexels e do Pixabay ficam no processo principal, cifradas pelo sistema (`safeStorage`), e nunca voltam à tela. Num Linux sem chaveiro, ficam em texto simples no banco local.
- O nivelamento só baixa o volume: um som mais baixo que o alvo fica como está.
- O tipo padrão ao importar continua "Música"; "Automático (detectar tipo)" é uma opção.
- Um número na busca casa com o começo da palavra: "192" acha "1920", e "20" não.

- A busca automática de capas manda à internet só palavras tiradas do título (e, para música, o artista e o álbum). `TENEBRISONA_COVER_SEARCH=off` a desliga; não há opção na tela. `OPENVERSE_TOKEN` é opcional: sem ele, o Openverse informa 10 buscas por dia. Se um site falha, os outros continuam.
- Fades, tom, filtro, pan e variação valem para um arquivo em um efeito do app; "Disparo repetido" e a redução do ambiente valem só na campanha.
- Um pacote importado não liga sozinho o ambiente do nível I.

- O Eco do Mito dura 3 s, e não os 60 a 90 s do requisito original: na mesa, o nível anterior parecia não acabar.
- A pausa da sessão só para a contagem do tempo; o som continua.
- O Vácuo também cala as falas gravadas; só a voz ao vivo e o zumbido continuam.
- Com uma mudança de investigador por salvar, nenhuma investigação abre: reler o banco a perderia.
- O investigador escolhido no Ao Vivo continua escolhido mesmo fora de jogo, para a perda não ir a outra pessoa.
- Soltar o botão de Forçar a Rolagem mantém o suspense; os botões, o sinal no cabeçalho ou "Parar tudo" encerram.
- O Ao Vivo não tem botão de saída: sai-se pelo Preparo, para um clique perdido não encerrar a sessão.
- O microfone fecha 50 ms depois do clique, para a voz sumir sem estalo.
- O eclipse, os selos e o letreiro da tela inicial são exceções do `DESIGN.md`; o detector as aponta em `dist-react/`.
- A tela inicial não tem mais "Pronto para investigar" nem "Créditos e atalhos": os créditos e os atalhos ficam em Configurações, e "Continuar" só aparece com uma investigação para continuar.
- O fundo da tela inicial leva cerca de 11 ms por quadro numa Intel UHD 630 a 1600x900, o maior tamanho em que é desenhado; se a placa não acompanha, ele diminui sozinho (`draw-quality.ts`). A medida é do desenho anterior; o atual, com o olho novo, custa quase o mesmo num computador sem placa de vídeo, e ainda não foi medido na UHD 630.

## Sons base

- Os seis sons da perseguição ainda não têm gravação: são sintetizados.
- Os 25 sons do app são gravações, em `resources/audio/native/`, fora do Git (`resources/audio/README.md`). Sem os arquivos, cada um volta ao sintetizador.
- Cada surto e cada choque de Sanidade tem 3 stings do app. Eles se revezam com o som do slot enquanto o Guardião não põe os seus. O volume do slot vale para todos; desligar o slot desliga os stings do app.
- Nível III do Mito: só coração e uma ambiência de caverna, sem batidas industriais. A ambiência pode ser desligada em Efeitos Nativos.
- O pacote v4 passou nos três filtros do validador. Os ouvidos foram os do Antigravity; 8 sons mudaram depois disso (`sanity.whispers_mid`, `madness.sensory_tinnitus`, `psychosomatic_disability_02`, `violence_02`, `flee_02`, `flee_03`, `hysteria_02` e `mania_02`) e só foram conferidos por medição.
- No celular de um jogador e no Foundry, o surto toca um sting do app. Sem as gravações, toca o som sintetizado.

## Para você decidir

- Os instaladores feitos pelo GitHub saem sem as gravações, como já acontece com a música do menu: as licenças não deixam pôr os arquivos no Git. Só o `dist:win` desta máquina as inclui. O rascunho da release agora avisa.

- O instalador não tem assinatura digital; exige comprar um certificado.
- A música do menu entra no instalador feito nesta máquina. Dar o crédito não é ter a licença: antes de distribuir, é preciso a autorização de quem detém os direitos.
- A fonte do letreiro, Aon Cari Celtic, não traz licença no arquivo nem no repositório. Confirme-a antes de distribuir.
- "Verificar atualizações" só responde quando houver uma release publicada em `Tenebrisona/tenebrisona-app`.

## Ainda quebrado

- Um MP3 ou AAC longo tocado nos primeiros instantes depois de importado ainda espera a leitura do arquivo inteiro: de 0,2 a 0,8 s num de 3 h.
- No Ao Vivo, nomes muito longos de cenas, playlists e investigadores (estes, em 800x600) terminam em reticências; o nome inteiro está na dica.
- A lista longa do Liber só mantém na página as linhas perto da vista. Falta conferir com o Narrador, cujo modo de leitura depende de a rolagem acompanhar.
- BPM e tom só foram conferidos em sinais sintetizados. A oitava do andamento sai certa em 54 de 61 ritmos que não serviram de ajuste (eram 44), sem perda em valsas e em músicas sem percussão; o ritmo `polyrhythm 70` piorou. O editor corrige com um clique (½ e ×2).
- E2E em Linux: em 26/12/2026, num contêiner sem placa de vídeo e com 4 CPUs, as 41 suítes passaram, 38 delas com três ao mesmo tempo. No mesmo dia passaram de novo com o som em movimento 3D, 40 delas com três ao mesmo tempo. O job `e2e-linux` continua fora do CI até várias execuções verdes no contêiner do projeto, que não foi testado depois de receber o `ffmpeg`. `menu-music` e `sound-shaping` falhavam de vez em quando com o processador ocupado; não falharam nesta rodada, nem `menu-music` com quatro processos ocupando as CPUs, então a causa não foi achada. Falta rodar tudo no Windows. Docker, CI e release: [devops.md](devops.md).
- Com o processador no máximo por vários segundos, um loop longo ainda pode ter um buraco na emenda: o som é decodificado em tempo real. Um loop de menos de cerca de 0,1 s não tem o relógio conferido e pode ganhar até 11 ms de silêncio.
- Reabrir o app na mesma fração de segundo em que ele fecha: o app agora espera até 2,45 s pela trava e pela pasta. Falta conferir no Windows se isso basta para o Chromium soltar a pasta.
- O disparo repetido não vale para efeitos tocados dentro de uma playlist, que toca um item por vez.
- O compasso é contado a partir do começo do corte ou, se ele for silencioso, do primeiro som, com o BPM fixo. Uma introdução sem batida, ou o BPM errado, ainda troca fora do compasso: 0,2 BPM de erro já dá mais de meio tempo em 3 minutos. O corte e o BPM se corrigem no editor. As músicas analisadas antes da migração 23 só ganham essa medida com uma nova análise: limpe o BPM e o tom no editor e use "Analisar".
- O Commons não tem filtro adulto: o app recusa imagens por uma lista de palavras, que pode deixar passar algo. A primeira imagem de um título ambíguo pode não ter relação com o som.

- As fontes de capas foram testadas com respostas simuladas; nenhuma busca real foi feita na internet. O `User-Agent` leva o endereço público do repositório.
- O eco de pedra, o aparelho antigo e o movimento 3D só foram conferidos por medição. Falta ouvir. O movimento só convence com fones: em caixas de som, resta a passagem de um lado ao outro.
- O módulo do Foundry precisa ser exportado e instalado de novo (1.2.0). O app avisa quando o conectado é mais antigo.
- O `yt-dlp` real não foi testado, só um simulado.

- Discord: só um Discord falso foi testado, e ele não fala a criptografia de ponta a ponta (DAVE). A biblioteca carrega e o pacote do Windows leva o binário certo, mas falta um canal de voz real.
- Mesa Conectada: o Chrome nega a ponte a uma página do Foundry aberta por `http://192.168…`. A ponte já responde com `Access-Control-Allow-Private-Network`, mas o Chrome atual só pede permissão em páginas seguras, e nenhum cabeçalho muda isso. O módulo avisa; use `http://localhost:30000` ou HTTPS.
- Mesa Conectada: os formatos de carta do CoC7 foram lidos no código do sistema, e nada foi testado num Foundry real. Antes do Foundry 13, o som privado depende de o servidor respeitar `recipients`, que não está na documentação: sem isso, o pacote chega aos outros navegadores, que o descartam sem tocar.
- Mesa Conectada: os navegadores do Foundry confiam uns nos outros. Um jogador que escreva código no console pode se passar por outra pessoa e fazer um colega ouvir um som ou deixar de ouvir; não consegue ouvir o que é de outro. É um limite do Foundry 13: a consulta entre navegadores chega sem dizer quem a enviou.

## Bloqueado (precisa de você)

- Proteger a `main`: no GitHub, Settings > Rules > Rulesets > New branch ruleset; alvo `main`; marque *Require a pull request*, *Require status checks* (`check (ubuntu-latest)` e `check (windows-latest)`) e *Block force pushes*.

## Teste manual no Windows

Nada abaixo foi verificado: os testes simulam a janela de salvar e o microfone, e rodam sem som.

1. `npm run dist:win`: instalar `dist/Tenebrisona Setup 0.1.0.exe`, de preferência por cima da 0.0.0, conferir se os dados vieram, abrir, importar um som, fechar, reabrir e desinstalar. Sem assinatura digital, o Windows pode avisar que o editor é desconhecido.
2. Exportar a linha do tempo pela janela de salvar do Windows, em Markdown e JSON.
3. Arrastar arquivos do Explorador para o Liber Azathoth.
4. Ouvir: os 10 surtos e os choques de Sanidade (caráter, e se a tensão cansa depois de minutos), sons com filtro e outro tom, faixas de Sanidade, Vácuo (com fala gravada e com microfone), os níveis I a III, Forçar a Rolagem duas vezes seguidas e a emenda dos loops.
5. Microfone real: as cinco vozes, altas e sem microfonia com o volume da voz em 100%; fechar no meio de uma fala, sem estalo; desconectar o aparelho com ele aberto. Falar com música tocando nas caixas e com fones, também com o app minimizado.
6. Escala do Windows em 125% e 150%, na placa de vídeo da mesa: textos, animação do menu e Ao Vivo sem corte.
7. Deixar uma cena rodando com o app minimizado por mais de 2 minutos.
8. Tocar sons, fechar o app logo em seguida e conferir a linha do tempo.
9. Percorrer Preparo e Ao Vivo com o Narrador.
10. Grimório v2: buscar capas de verdade para uma música, um ambiente e um efeito; colar uma imagem com `Ctrl+V`; importar de um link com o `yt-dlp` instalado; exportar um pacote e importá-lo em outro computador.
11. Montar uma Cena Contínua com chuva, música e stings: ouvir a transição para outra cena, o ritmo dos stings e o Vácuo no meio dela.
12. Montar uma cena com stems de verdade da mesma música (mesmo tamanho e BPM), um por nível: ouvir as trocas de nível, o Vácuo no meio e se 15 min de stems decodificados pesam no computador da mesa.
13. Ouvir as cinco acústicas, um loop com introdução e dois sons nivelados, um depois do outro.
14. Saídas: a mesa num cabo virtual (VB-CABLE) e o fone do Guardião em outro aparelho; falar ao vivo e conferir que a voz não volta no fone; tirar o fone e recolocar com música tocando. Medir de ouvido o atraso entre as duas saídas.
15. Fones da Mesa com um Android e um iPhone na mesma rede: aceitar o aviso do Firewall do Windows, ler o QR Code, ouvir um surto privado e desligar o Wi-Fi no meio de um surto. Com a tela apagada: esperar 15 minutos fora da tomada e sussurrar; pausar e tocar pela tela de bloqueio; receber uma ligação; tirar o fone.
16. Foundry real com o CoC7: gravar o módulo, colar o token, tirar Sanidade na ficha, forçar uma rolagem (simples, combinada e oposta) e começar um combate. Importar o elenco. Um teste de Sanidade até o fim do surto, subir Mythos de Cthulhu, uma perseguição do sistema, ativar um mapa com Cena, um botão num Journal e o painel, no Foundry 13 e no 14, com e sem Dice So Nice. Com um jogador em outro computador: um surto privado e um sussurro, que só ele deve ouvir.
17. Ouvir "Cripta Abafada", "Submerso em R'lyeh" e "Gramofone 1925", a cópia da voz "Rádio 1920" ao lado da original e outra voz com "Rádio antigo". Fechar e reabrir o app o mais rápido possível.
18. Transições: com duas músicas de BPM e tom conferidos, trocar no Ao Vivo entre tons que combinam e que não combinam, deixar uma playlist passar de faixa e apertar "Parar tudo" no meio da troca.
19. Perseguição: ouvir os quatro terrenos da distância 5 à 1, nas caixas e no fone, com e sem música; os golpes de tropeço, captura e alívio; a volta da música em 3 s. O peso de cada som só foi medido, não ouvido.
20. Submix: com uma Cena Contínua ligada, entrar e sair do Modo Diálogo enquanto a mesa conversa (15 dB bastam?), e silenciar cada canal, nas caixas da mesa.
21. Discord real: rodar `npm install`, criar o bot pelo guia da tela, colar o token, convidar o bot e entrar no canal. Em outro computador ou celular: ouvir a trilha em estéreo por alguns minutos, com e sem a voz ao vivo; tirar o bot do canal pelo Discord; desligar a internet por 10 s; fechar o app e ver o bot sair na hora.
