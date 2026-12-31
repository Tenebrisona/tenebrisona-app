# Status

[English](status.md) · **Português (Brasil)**

Este arquivo diz como o app está hoje. O que cada fase entregou, como foi anotado na época, está no [diário das fases](archive/phase-log.md); o porquê de cada comportamento, em [app-decisions.pt-BR.md](product/app-decisions.pt-BR.md).

- **Versão:** 1.5.0, com o módulo 2.0.1 do Foundry (console, configurações, Regiões, atalhos e fichas). A 0.3.0, de 27/12/2026, foi a primeira que se atualiza sozinha.
- **Código:** [Tenebrisona/tenebrisona-app](https://github.com/Tenebrisona/tenebrisona-app), público, sob Apache-2.0. A `main` só recebe PRs com o CI verde.
- **Site:** [tenebrisona.com](https://tenebrisona.com), ainda sem página publicada em 26/12/2026.

## O que funciona

| Módulo | Estado |
|---|---|
| Investigações, investigadores e Linha do tempo | Pronto, com exportação em Markdown e JSON |
| Liber Azathoth | Pronto: importação, corte, volume, tags, coleções, capas, BPM e tom |
| Preparo e Ao Vivo | Pronto: efeitos, loops, playlists, Cenas Contínuas (com mixer ao vivo) e Sequenciais (com GO), Submix, Dossiê sobre o Palco |
| Sanidade, surtos e cicatriz | Pronto, com desfazer a última perda; cada surto tem golpe, sequência e ritmo próprios, ainda não ouvidos numa sessão, e pode ter as músicas do Guardião |
| À beira da morte | Pronto, no app e no celular; o coração só foi medido, falta ouvir numa sessão |
| Epílogo (fase de desenvolvimento) | Pronto, conferido com o Livro do Guardião; falta usar num fim de capítulo real |
| Mythos Meter, Vácuo e Forçar a Rolagem | Pronto |
| Atalhos fora do app | Prontos, desligados de fábrica; conferidos com teclas do sistema no Linux (X11), falta no Windows |
| Perseguição | Pronta; cada terreno tem as próprias gravações |
| Voz do Guardião e Criador de Vozes | Pronto; falta conferir com microfone real |
| Configurações | Pronto, em quatro abas; em 29/12/2026, as suítes E2E que passam por elas foram rodadas no Linux, e falta conferir no Windows |
| Fones da Mesa | Pronto; falta conferir com celulares reais |
| Foundry VTT (CoC7) | Pronto; o sync do elenco foi conferido no Foundry 13.350, e falta o resto |
| Discord | Pronto; falta conferir num canal real |
| Bot da comunidade ([Archivist](../integrations/discord-archivist/README.pt-BR.md)) | No servidor real desde 27/12/2026, onde não conseguia escrever em `#github-feed`, e os anúncios da 0.3.0 e da 0.3.1 falharam por falta de permissão. A autoconferência e o piloto automático respondem a isso; testados só com um Discord falso, falta ligá-los lá |
| Atualização dentro do app | Pronta. No Windows, uma cópia de teste do instalador se atualizou e reabriu com os dados; falta conferir com uma release real, e com o AppImage no Linux |
| Cópias de segurança | Prontas: uma por dia de uso, antes de excluir uma investigação e em outra pasta, com restauração. Testadas no Linux; falta conferir no Windows, com OneDrive e um pendrive |
| Registro de falhas | Pronto, em `logs/`, com botão para copiar o diagnóstico |
| Spotify | Não existe ainda ([ADR 0003](adr/0003-spotify-and-local-audio.pt-BR.md)) |

## Próxima tarefa

A escolher. A próxima versão sai sozinha, como em [devops.pt-BR.md](devops.pt-BR.md#release).

## Para o dono do projeto decidir

- **Música do menu:** entra na primeira release. O compositor permite o uso grátis em projetos não comerciais, com crédito ([termos](../resources/audio/README.pt-BR.md#termos-da-música)). Se um dia o app der dinheiro, é preciso pedir a ele antes.
- **Instaladores do GitHub:** tiram a música e as gravações de um repositório privado e precisam do segredo `AUDIO_TOKEN` ([devops.pt-BR.md](devops.pt-BR.md#música-do-menu-e-gravações)).
- **Assinatura digital:** o instalador não tem; exige comprar um certificado.
- **Fonte do letreiro:** Aon Cari Celtic, de Cari Buziak. Em 27/12/2026, o [Font Meme](https://fontmeme.com/fontes/fonte-aon-cari-celtic/) a listava como grátis, com a etiqueta "uso comercial". Nem essa página nem o arquivo da fonte trazem o texto de uma licença, ou dizem se o arquivo pode ser redistribuído em um app, um repositório ou um site. O dono do projeto aceitou isso para a 0.1.0. Para resolver de vez, pergunte à autoria pelo [site oficial](https://aon-celtic.com/).

## Ainda quebrado ou por conferir

### No app

- Um MP3 ou AAC longo tocado nos primeiros instantes depois de importado ainda espera a leitura do arquivo inteiro: de 0,2 a 0,8 s num de 3 h.
- No Ao Vivo, nomes muito longos de cenas, playlists e investigadores (estes, em 800x600) terminam em reticências; o nome inteiro está na dica.
- A lista longa do Liber só mantém na página as linhas perto da vista. Falta conferir com o Narrador, cujo modo de leitura depende de a rolagem acompanhar.
- BPM e tom só foram conferidos em sinais sintetizados. A oitava do andamento sai certa em 54 de 61 ritmos que não serviram de ajuste (eram 44), sem perda em valsas e em músicas sem percussão; o ritmo `polyrhythm 70` piorou. O editor corrige com um clique (½ e ×2).
- Com o processador no máximo por vários segundos, um loop longo ainda pode ter um buraco na emenda: o som é decodificado em tempo real. Um loop de menos de cerca de 0,1 s não tem o relógio conferido e pode ganhar até 11 ms de silêncio.
- Reabrir o app na mesma fração de segundo em que ele fecha: o app agora espera até 2,45 s pela trava e pela pasta. Falta conferir no Windows se isso basta para o Chromium soltar a pasta.
- O disparo repetido não vale para efeitos tocados dentro de uma playlist, que toca um item por vez.
- O compasso é contado a partir do começo do corte ou, se ele for silencioso, do primeiro som, com o BPM fixo. Uma introdução sem batida, ou o BPM errado, ainda troca fora do compasso: 0,2 BPM de erro já dá mais de meio tempo em 3 minutos. O corte e o BPM se corrigem no editor. As músicas analisadas antes da migração 23 só ganham essa medida com uma nova análise: limpe o BPM e o tom no editor e use "Analisar".
- O Commons não tem filtro adulto: o app recusa imagens por uma lista de palavras, que pode deixar passar algo. A primeira imagem de um título ambíguo pode não ter relação com o som.
- As fontes de capas foram testadas com respostas simuladas; nenhuma busca real foi feita na internet. O `User-Agent` leva o endereço público do repositório.
- O eco de pedra, o aparelho antigo e o movimento 3D só foram conferidos por medição. Falta ouvir. O movimento só convence com fones: em caixas de som, resta a passagem de um lado ao outro.
- O `yt-dlp` real não foi testado, só um simulado. No Windows, cancelar um download usa o `taskkill`, também só simulado.
- Restaurar uma cópia fecha o app e o abre de novo: a reabertura automática não foi conferida nos pacotes, sobretudo na versão portátil.
- A tela ligada no Ao Vivo só foi conferida pelo pedido que o app faz ao sistema, e não com um monitor de verdade.
- As dependências do empacotamento mudaram (`glob`, `minimatch` e `tar`): o AppImage foi gerado; no Windows, o conteúdo do pacote também, mas falta gerar e instalar o instalador inteiro.

### Discord, celulares e Foundry

- O módulo do Foundry precisa ser exportado e instalado de novo (2.0.1). O módulo novo precisa do app 0.6.0: com um mais antigo, só os comandos de antes funcionam. O app avisa quando o conectado é mais antigo.
- Discord: só um Discord falso foi testado, e ele não fala a criptografia de ponta a ponta (DAVE). A biblioteca carrega e o pacote do Windows leva o binário certo, mas falta um canal de voz real.
- O Chrome nega a ponte a uma página do Foundry aberta por `http://192.168…`. A ponte já responde com `Access-Control-Allow-Private-Network`, mas o Chrome atual só pede permissão em páginas seguras, e nenhum cabeçalho muda isso. O módulo avisa; use `http://localhost:30000` ou HTTPS.
- Os formatos de carta do CoC7 foram lidos no código do sistema, e num Foundry real só o sync do elenco foi testado. Antes do Foundry 13, o som privado depende de o servidor respeitar `recipients`, que não está na documentação: sem isso, o pacote chega aos outros navegadores, que o descartam sem tocar.
- Os navegadores do Foundry confiam uns nos outros. Um jogador que escreva código no console pode se passar por outra pessoa e fazer um colega ouvir um som ou deixar de ouvir; não consegue ouvir o que é de outro. É um limite do Foundry 13: a consulta entre navegadores chega sem dizer quem a enviou.

### Testes

- Acessibilidade: a suíte `accessibility` passa o axe-core pela tela inicial, por Configurações, pelo Liber, pelo Preparo e pelo Ao Vivo, em 800x600 e 1280x720, e falha com qualquer problema de WCAG 2.2 AA que ele encontre. Duas exceções têm no nome mais do que cabe na tela: a rodada da perseguição e o investigador na Sanidade. O axe não vê tudo: falta o teste com um leitor de tela.
- E2E em Linux: em 26/12/2026, num contêiner sem placa de vídeo e com 4 CPUs, as 41 suítes passaram, 38 delas com três ao mesmo tempo. No mesmo dia passaram de novo com o som em movimento 3D, 40 delas com três ao mesmo tempo. O job `e2e-linux` continua fora do CI até várias execuções verdes no contêiner do projeto, que não foi testado depois de receber o `ffmpeg`. `menu-music` e `sound-shaping` falhavam de vez em quando com o processador ocupado; não falharam nesta rodada, nem `menu-music` com quatro processos ocupando as CPUs, então a causa não foi achada. Falta rodar tudo no Windows. Docker, CI e release: [devops.pt-BR.md](devops.pt-BR.md).
- Com três suítes ao mesmo tempo em 4 CPUs, dois testes de `home` (os do "Continuar") falham de vez em quando, e já falhavam na 0.6.5. Sozinha, a suíte passa. A causa não foi achada.

## Teste manual no Windows

Nada abaixo foi verificado: os testes simulam a janela de salvar e o microfone, e rodam sem som.

1. `npm run dist:win`: instalar `dist/Tenebrisona Setup 0.1.0.exe`, de preferência por cima da 0.0.0, conferir se os dados vieram, abrir, importar um som, fechar, reabrir e desinstalar. Sem assinatura digital, o Windows pode avisar que o editor é desconhecido.
2. Exportar a linha do tempo pela janela de salvar do Windows, em Markdown e JSON.
3. Arrastar arquivos do Explorador para o Liber Azathoth.
4. Ouvir: a música de um surto, com um MP3 longo, ao entrar, ao encerrar e com "Parar tudo"; os 10 surtos (em 31/12/2026, 18 sons mudaram e 5 do celular são novos, só medidos) e os choques de Sanidade (caráter, e se a tensão cansa depois de minutos), sons com filtro e outro tom, faixas de Sanidade, Vácuo (com fala gravada e com microfone), os níveis I a III, Forçar a Rolagem duas vezes seguidas e a emenda dos loops.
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
15. Fones da Mesa com um Android e um iPhone na mesma rede: aceitar o aviso do Firewall do Windows, ler o QR Code (tinta sobre pergaminho, também com pouca luz), abrir o tomo, perder Sanidade pelo celular, trocar cartas, ouvir um surto privado e desligar o Wi-Fi no meio de um surto. Com a tela apagada: esperar 15 minutos fora da tomada e sussurrar; pausar e tocar pela tela de bloqueio; receber uma ligação; tirar o fone.
16. Foundry real com o CoC7: gravar o módulo, colar o token, tirar Sanidade na ficha, forçar uma rolagem (simples, combinada e oposta) e começar um combate. Importar o elenco. Um teste de Sanidade até o fim do surto, subir Mythos de Cthulhu, uma perseguição do sistema, ativar um mapa com Cena, um botão num Journal, o console, a janela de configuração, uma Região com cada ação, os atalhos, arrastar para a barra de macros e para um Journal, o menu do editor, a placa das Playlists, o selo da ficha e o da carta de Sanidade, e um token sem vínculo, no Foundry 13 e no 14, com e sem Dice So Nice. Com um jogador em outro computador: um surto privado e um sussurro, que só ele deve ouvir.
17. Ouvir "Cripta Abafada", "Submerso em R'lyeh" e "Gramofone 1925", a cópia da voz "Rádio 1920" ao lado da original e outra voz com "Rádio antigo". Fechar e reabrir o app o mais rápido possível.
18. Transições: com duas músicas de BPM e tom conferidos, trocar no Ao Vivo entre tons que combinam e que não combinam, deixar uma playlist passar de faixa e apertar "Parar tudo" no meio da troca.
19. Perseguição: ouvir os quatro terrenos da distância 5 à 1, nas caixas e no fone, com e sem música; os golpes de tropeço, captura e alívio; a volta da música em 3 s. O peso de cada som só foi medido, não ouvido.
20. Submix: com uma Cena Contínua ligada, entrar e sair do Modo Diálogo enquanto a mesa conversa (15 dB bastam?), e silenciar cada canal, nas caixas da mesa.
21. Discord real: rodar `npm install`, criar o bot pelo guia da tela, colar o token, convidar o bot e entrar no canal. Em outro computador ou celular: ouvir a trilha em estéreo por alguns minutos, com e sem a voz ao vivo; tirar o bot do canal pelo Discord; desligar a internet por 10 s; fechar o app e ver o bot sair na hora.
22. Atalhos fora do app: ligar `Alt+Shift` em Configurações, abrir uma investigação e, com o Foundry e depois o leitor de PDF em foco, usar cada tecla; segurar `Alt+Shift+V` por 3 s (o Vácuo não pode piscar); conferir que o menu do outro programa não abre ao soltar o `Alt` e que o idioma do teclado não troca.
23. Atmosfera: com uma cena de chuva e stings ligada, mover a Macro-Intensidade de 0% a 100% e ouvir se os extremos convencem; pausar os stings num monólogo. Uma cena com GO no meio de uma conversa.
