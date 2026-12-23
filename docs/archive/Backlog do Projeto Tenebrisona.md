# **![][image1]**

# **Documentação de Módulos**

## **1\. Módulos Principais (Core Application)**

### **1.1. Gerenciador de Investigações (Tela de Início)**

*O painel de controle e a memória da sua campanha de horrores.*

**Visão Geral** O ponto de entrada do Guardião. É aqui que você organiza o estado global de suas campanhas e sessões ativas. Mais do que um simples menu, é um rastreador do declínio mental do seu grupo, permitindo gerenciar desde *one-shots* rápidas até campanhas massivas de forma centralizada.

**Ferramentas do Guardião (Funcionalidades)**

* **Organização de Aventuras:** Crie, edite e categorize suas sessões (One-shot ou Campanha).  
* **Painel dos Investigadores:** Cadastre os jogadores, nomes dos personagens, status de sobrevivência e, mais criticamente, o **Nível de Sanidade Atual** de cada um.  
* **Mapa Emocional da Sessão (Timeline):** O sistema cria um log automático e cronológico em segundo plano (ex: "Sanidade do grupo caiu para 40%", "Surto de Paranoia ativado", "Faixa X tocou"). Ao final, você tem um relatório do ritmo de tensão da sessão, perfeito para preparar os resumos do próximo encontro.

### **1.2. Liber Azathoth (Biblioteca e Downloads) (Tela de Início)**

*O grimório auditivo e repositório central da sua campanha.*

**Visão Geral** A área de gerenciamento de *assets* do Guardião. Unifique a busca de áudios externos e a organização de arquivos locais em um único ecossistema, garantindo que suas trilhas de terror e efeitos sonoros estejam sempre catalogados e prontos para o momento de tensão exato.

**Ferramentas do Guardião (Funcionalidades)**

* **Acervo Híbrido:** Importe arquivos locais rapidamente arrastando-os para a tela (*drag-and-drop*) ou busque e baixe áudios de fontes externas diretamente pelo aplicativo.  
* **Edição Segura e Não-Destrutiva:** Ajuste o volume base e marque pontos de corte (tempo de início e fim) para remover silêncios indesejados e criar loops perfeitos. Tudo isso sem modificar ou danificar o arquivo original.  
* **Análise Automática:** Ao importar uma faixa, o aplicativo lê instantaneamente o BPM (batidas por minuto) e o tom musical dominante. Isso prepara o terreno para que o *Mythos Meter* faça transições sonoras suaves e coerentes, evitando conflitos musicais que quebrem a imersão da mesa. 

### **1.3. Playlists e Soundboard Imersivo (Ducking) (Dentro da Investigação)**

*O convés de performance dinâmica durante os clímax da sessão.*

**Visão Geral** A tela principal de execução do jogo. Projetada para fluidez absoluta, ela mescla texturas atmosféricas contínuas (chuva, drones, música de fundo) com efeitos sonoros pontuais de alto impacto. O foco é a automação narrativa: a máquina gerencia os volumes para que o Guardião foque 100% na interpretação e na história.

**Ferramentas do Guardião (Funcionalidades)**

* **Interface Híbrida:** De um lado, os reprodutores de loop contínuo (música e clima). Do outro, a grade de botões táticos (*One-Shots*) categorizados por tags (Tiros, Monstros, Portas) para improvisação rápida.  
* **Efeito Ducking Cinematográfico:** Quando um som de impacto (como um tiro) é disparado, o volume da música de fundo sofre uma redução suave e automática. Assim que o efeito termina, a música retorna, garantindo que o susto seja ouvido com clareza cristalina.  
* **Modo "Preparo" vs. "Ao Vivo":** Um sistema anti-distração. No *Modo Preparo*, você tem controles complexos para montar e testar playlists. No *Modo Ao Vivo* (durante o jogo), a interface é limpa radicalmente, deixando apenas botões de disparo enormes para evitar cliques errados na hora da tensão.  
* **Fila de Efeitos (Sequenciador de Cenas):** Crie macros narrativas. Em vez de clicar freneticamente, prepare um bloco como: *\[Silêncio 2s\] → \[Porta Rangendo\] → \[Passos\] → \[Batida na Madeira\]*. Durante a cena, aperte apenas um botão e deixe o app fazer a coreografia sonora enquanto você narra o momento.

## **2\. Mecânicas de Call of Cthulhu** 

### **2.1. Modulador de Voz do Guardião (Chamado) (Dentro da Investigação)**

*Incorpore as entidades do Mito com a sua própria voz em tempo real.*

**Visão Geral** Uma ferramenta de interpretação para NPCs e monstros. Capta a voz do mestre pelo microfone, aplica processamento de áudio ao vivo e a devolve pelos alto-falantes da mesa completamente distorcida, garantindo imersão total ao interpretar criaturas inumanas.

**Ferramentas do Guardião (Funcionalidades)**

* **Presets de Entidades do Mito:** Configurações pré-salvas. O preset "Profundo" (Deep One) simula uma voz borbulhante e submersa, enquanto "Nyarlathotep" faz sua voz ecoar estereofônicamente de todos os cantos da sala.  
* **Knobs de Personalidade:** Personalize o monstro na hora. Ajuste rapidamente 2 a 3 parâmetros (como "Profundidade do Eco" ou "Velocidade do Borbulho") sem sair do preset base, criando variações vocais para diferentes cultistas ou deuses.

### **2.2. Controle de Sanidade (Sanity Distortion) (Dentro da Investigação)**

*A trilha sonora enlouquece junto com os investigadores.*

**Visão Geral** Um sistema de degradação auditiva amarrado ao estado mental dos personagens. Conforme a sanidade da mesa desaba, a música que os jogadores estão ouvindo sofre distorções severas e progressivas, envolvendo o ambiente físico no mesmo pânico que os personagens sentem.

**Ferramentas do Guardião (Funcionalidades)**

* **Sanidade Ponderada:** O sistema calcula uma média da mesa, mas você pode ativar a degradação baseado na sanidade individual de quem está pior.  
* **Comportamento por Limiar:** \* Abaixo de 50%: A música desafina levemente e ganha um eco persistente.  
  * Abaixo de 20%: A música falha como um disco arranhado e pequenos sussurros aleatórios surgem no fundo.  
* **Isolamento Acústico (Ataque de Pânico):** Quando a sanidade cai abaixo de 10%, a música principal sofre um abafamento extremo (como estar debaixo d'água), enquanto os "sussurros" ficam agudos e limpos, soando como se estivessem dentro da cabeça do jogador.  
* **Recuperação Traumática:** Quando os investigadores recuperam sanidade, a música não volta ao normal imediatamente. Ela hesita e "tenta" se recuperar lentamente, refletindo a dificuldade de curar um trauma real.

### **2.3. O Medidor de Tensão do Mito (Mythos Meter) (Dentro da Investigação)**

*O controle de batimentos cardíacos da sua narrativa.*

**Visão Geral** Um controlador de 3 estágios desenhado para escalar o perigo de uma cena investigativa sem interromper a música ou causar cortes abruptos. A tensão sonora cresce organicamente de forma imperceptível até explodir em um encontro.

**Ferramentas do Guardião (Funcionalidades)**

* **Escalada em 3 Níveis:** \* *Nível 1:* Ambiente investigativo normal.  
  * *Nível 2:* Adicionar um "drone" (zumbido) grave contínuo e perturbador.  
  * *Nível 3 (Encontro):* Insere batimentos cardíacos opressivos e batidas industriais/graves.  
* **Transições Perfeitas:** O aplicativo ajuda você a escolher músicas em tons musicais compatíveis na *Liber Azathoth*, para que os Níveis entrem sem gerar uma cacofonia dissonante acidental.  
* **Gatilho de "Vácuo" (Drop to Silence):** Com um atalho, passe do caos do Nível 3 para o silêncio absoluto instantaneamente (deixando apenas um zumbido quase inaudível). Perfeito para o microssegundo antes do monstro atacar.  
* **Eco do Mito:** Ao diminuir a tensão (fugir do monstro), o áudio pesado recua muito lentamente (60 a 90 segundos), mantendo o alívio dos jogadores sob suspeita.

### **2.4. Gatilhos de "Surtos de Loucura" (Madness) (Dentro do Controle de Sanidade)**

*O som da mente compreendendo o horror cósmico.*

**Visão Geral** Macros extremas de áudio pré-programadas para refletir as regras exatas de falha de sanidade do sistema. Mais do que simples "botões de susto", este módulo automatiza o temido Teste de Inteligência (INT), decidindo o destino auditivo do personagem de forma procedural e sobrepondo a atmosfera normal instantaneamente.

**Ferramentas do Guardião (Funcionalidades)**

* **O Gatilho de Inteligência (Auto-Surto):** Quando um investigador perde 5 ou mais pontos de Sanidade de uma vez, ele rola INT. Se ele *passar* no teste (compreendendo o horror), você simplesmente clica no botão "Acesso de Loucura". O próprio sistema sorteia o tipo de trauma (baseado na tabela de 1d10 do Livro do Guardião) e dispara a sonoplastia exata na mesma hora, poupando você de rolar dados e procurar sons no meio do clímax.  
* **Surtos Específicos do Sistema:** Cada resultado sorteado tem sua própria assinatura sonora caótica.  
  * *Paranoia:* Corta a música para um silêncio mortal, seguido de sons de passos rápidos circulando a mesa.  
  * *Cegueira/Surdez Psicossomática:* Abafa todo o áudio da aplicação severamente, deixando apenas um zumbido agudo ensurdecedor.  
  * *Violência/Fuga:* Dispara batimentos cardíacos a 180bpm com distorção pesada sobre a música.  
* **Loucura Temporária vs. Indefinida:** O aplicativo diferencia o nível de trauma. Um Acesso Temporário é uma explosão sonora curta (refletindo as rodadas de perda de controle). Porém, se o painel detectar que o jogador atingiu *Loucura Indefinida* (perdeu 20% da sanidade em um dia), o sistema vincula uma "Cicatriz Sonora" ao personagem: um sussurro ininteligível em volume 1% que tocará eternamente por baixo da trilha sonora até que a campanha acabe ou ele seja internado em um asilo.  
* **Alucinações Focadas (Para Fones/Online):** Caso a mesa utilize fones (ou integração via link web futuramente), o Guardião pode rotear a sonoplastia do Acesso de Loucura apenas para a máquina do jogador afetado. Só ele ouvirá os passos invisíveis e as vozes, criando o mais puro pavor psicológico enquanto o resto da mesa ouve a música normal.

### **2.5. Efeito de Suspense para "Forçar a Rolagem" (Push the Roll) (Dentro da Investigação)**

*O som da aposta mais perigosa do jogo.*

**Visão Geral** A mecânica de áudio baseada no conceito clássico do sistema (Forçar a Rolagem). Transforma o momento de rolar os dados novamente, correndo risco de morte, em uma escalada de tensão palpável para todos na sala.

**Ferramentas do Guardião (Funcionalidades)**

* **Interação Contínua (Segure para a Tensão):** Pressione e segure o botão enquanto o jogador balança os dados nas mãos. A música abaixa e um batimento cardíaco com respiração ofegante começa a subir de volume e velocidade continuamente.  
* **A Resolução da Rolagem:** Ao soltar o botão para cima (Sucesso), os batimentos dissipam em um acorde de alívio suave. Soltar para baixo (Falha) silencia a sala e dispara um *jumpscare* violento ou um sino fúnebre.

## **Considerações Arquiteturais Transversais**

**Motor de Áudio Centralizado.** Todos os módulos devem conversar com um único `AudioEngine` singleton. Hoje, como cada módulo está descrito de forma relativamente independente, há risco de múltiplos contextos de áudio concorrentes. Um barramento central com submixes nomeados (`ambientBus`, `sfxBus`, `voiceBus`, `madnessBus`) resolve isso e permite que o ducking, a sanidade e o Mythos Meter operem de forma coesa sobre os mesmos nós.

**Estado de Jogo como Máquina de Estados.** Em vez de condicionais espalhados (`if sanidade < 20`), modelar o estado do jogo como uma máquina de estados explícita com transições definidas. Isso torna o comportamento previsível, testável, e facilita a futura integração com VTTs que precisarão enviar eventos de estado para a aplicação.

# **Gerenciador de Investigações**

### **1\. Visão Geral**

O Gerenciador de Investigações atua como o centro de comando narrativo e o ponto de entrada principal do Guardião. Ele é responsável por orquestrar o estado global das aventuras ativas, garantindo que a atmosfera, o progresso e o desgaste mental dos personagens estejam sempre integrados. Mais do que um simples organizador de menus, ele é o motor de contexto que dita como o sistema de áudio deve reagir às mudanças drásticas e traumáticas da sessão.

### **2\. Funcionalidades Principais**

* **Organização de Aventuras (CRUD):** Interface completa para criar, ler, atualizar e arquivar investigações. Permite categorizar as narrativas facilmente entre aventuras curtas de "One-shot" (como *The Haunting*) e projetos de longo prazo definidos como "Campanha" (como as extensas sessões de *Masks of Nyarlathotep*).  
* **Gestão de Investigadores:** Cadastro e acompanhamento do elenco da mesa, monitorando constantemente métricas essenciais como: Nome do Jogador, Nome do Personagem, Nível de Sanidade Atual e Status de Sobrevivência (Vivo, Morto ou Enlouquecido).  
* **Timeline da Sessão (Mapa Emocional):** Um log cronológico que corre silenciosamente em segundo plano, registrando eventos críticos de forma automatizada. Ele captura o momento exato em que a sanidade de um investigador despenca, cruza essa informação com qual trilha sonora ou efeito ambiental estava tocando, e anota quais gatilhos de surto de loucura foram disparados. Ao final da sessão, entrega ao Guardião um "mapa emocional" da partida, excelente para analisar o ritmo da tensão e perfeitamente exportável como um resumo de sessão.

### **3\. Arquitetura e Implementação Técnica**

A separação de responsabilidades neste módulo garante uma performance robusta sem engasgos de áudio durante o jogo:

* **Armazenamento de Dados (Backend Local):** Toda a persistência de campanhas e personagens ocorre no processo *Main* do Electron. A manipulação de dados é feita através de um banco de dados **SQLite** (para consultas mais complexas de log) ou através da escrita de **arquivos estáticos em JSON**, garantindo carregamento rápido.  
* **Gerenciamento de Estado (Frontend):** No processo *Renderer*, os dados vitais da sessão — com foco central no Nível de Sanidade e no status dos investigadores — são injetados em um estado global do React. Isso é feito utilizando a **Context API** ou o **Zustand**.  
* **Reatividade do Áudio:** O módulo foi desenhado para agir como um controlador reativo. A arquitetura garante que, assim que a interface (UI) recebe uma alteração no estado global de sanidade, gatilhos são disparados automaticamente em direção aos nós da *Web Audio API*, reajustando dinamicamente os filtros do sistema sem que o Guardião precise manipular as abas de áudio manualmente.

### **4\. Roadmap e Expansões Futuras**

* **Integração de Fichas via VTT (Webhooks):** Implementação de uma ponte de comunicação (parser JSON ou webhooks) para sincronizar o status dos personagens com mesas virtuais (como Roll20 ou Foundry VTT). Uma perda de sanidade lançada no VTT atualiza o estado do React imediatamente, acionando as respostas de áudio de forma automatizada.  
* **Exportação Avançada do Log:** Adicionar a capacidade de compilar a "Timeline da Sessão" em formatos de leitura amigáveis (Markdown ou PDF), servindo como o esqueleto do diário do Guardião ou um registro histórico direto para os jogadores relembrarem as perdas traumáticas da noite anterior.

### **Liber Azathoth (Biblioteca e Downloads)**

### **1\. Visão Geral**

O Liber Azathoth atua como grimório auditivo e repositório central da aplicação. Ele é o responsável direto por toda a logística de mídia: integração de serviços de streaming, ingestão local, catalogação e preparação de faixas antes que cheguem à mesa. Projetado para otimizar o tempo do Guardião, este módulo unifica a vasta biblioteca do Spotify com o arsenal de arquivos e efeitos locais do sistema em um único ecossistema. Isso garante que trilhas sonoras orquestrais e efeitos de terror imersivos estejam sempre prontos, padronizados e organizados para a narrativa.

### **2\. Funcionalidades Principais**

* **Integração Spotify API:** Área dedicada para o Guardião realizar o login com sua conta Spotify Premium. Permite pesquisar diretamente no acervo do Spotify, acessar playlists pessoais e salvar faixas (URIs) no banco de dados da campanha para uso instantâneo durante a sessão.  
* **Gerenciamento Híbrido de Assets:** Suporta tanto a execução de trilhas via nuvem (Spotify) quanto a importação de arquivos locais (via *drag-and-drop* ou yt-dlp/spotdl) para efeitos sonoros pesados e trilhas que exigem manipulação extrema (o mestre escolhe se ele vai adicionar uma música nova no sistema ou um efeito sonoro).  
* **Edição Não-Destrutiva e Metadados:** Controles embutidos para preparar o áudio para a sessão. Permite definir o volume base ideal para cada faixa e estabelecer pontos de corte (tempo de início e tempo de fim).  
* **Análise Automática de BPM e Tom (Harmonia do Mito):** (Aplicável a arquivos locais) No momento da importação, o sistema analisa a faixa para estimar suas batidas por minuto (BPM) e seu tom musical dominante, criando uma base para *crossfades* musicalmente coerentes no Mythos Meter.

### **3\. Arquitetura e Implementação Técnica**

* **Autenticação OAuth (Backend do Electron):** O processo *Main* do Electron gerencia o fluxo de login seguro. Ele abre uma janela auxiliar (`BrowserWindow`) apontando para a página de autorização do Spotify. Ao receber o redirecionamento (Callback URI), o Electron intercepta o código de acesso, troca pelo *Access Token* e o envia para o processo *Renderer* (React) via IPC, armazenando-o de forma segura.  
* **Motor de Execução Híbrido (O Grande Desafio Técnico):** \* **Spotify Web Playback SDK:** Faixas do Spotify não podem ter seus dados de áudio brutos extraídos para o *Tone.js* devido ao DRM. O React utilizará o SDK do Spotify para instanciar um *player* invisível. A interface controlará o *Play/Pause*, *Seek* e *Volume* (permitindo o efeito de *Ducking* reduzindo o volume da API do Spotify dinamicamente).  
  * **Web Audio API / Tone.js:** Exclusivo para arquivos locais. Somente os arquivos locais (One-Shots, Drones, Sussurros) passarão pelos filtros de *Sanity Distortion* (Pitch Shift e Reverb), pois exigem acesso total ao `AudioBuffer`.  
* **Downloads de Backup em Background:** Caso o Guardião precise aplicar o filtro de Sanidade em uma música específica do Spotify, a interface pode disparar um comando silencioso para o processo *Main* usar o módulo `child_process` e baixar a respectiva faixa localmente usando `yt-dlp`, transferindo-a do domínio "Nuvem" para o domínio "Local".

### **4\. Roadmap e Expansões Futuras**

* **Sincronização Automática de Tomos (Spotify Playlists Sync):** Uma funcionalidade onde o Guardião cola a URL de uma playlist do Spotify e o aplicativo espelha essa estrutura no banco de dados local do Tenebrisona, pré-carregando as metainformações (capa do álbum, durações) para acesso offline à interface.  
* **Pré-visualização de Ondas (Waveform UI):** Implementar um renderizador visual da onda sonora na tela de edição não-destrutiva (como o Wavesurfer.js) para arquivos locais, permitindo que o Guardião faça os cortes de tempo de início e fim visualmente, garantindo loops perfeitos.

# **Playlists e Soundboard Imersivo**

### **1\. Visão Geral**

O painel de *Playlists e Soundboard* é o convés de performance dinâmica do Guardião durante a sessão. Ele foi projetado para ser uma interface de execução fluida, mesclando texturas atmosféricas contínuas (clima, música de fundo) com efeitos sonoros pontuais de alto impacto. O grande diferencial deste módulo é a sua capacidade de automação narrativa e proteção contra erros operacionais, permitindo que o foco do mestre permaneça 100% na interpretação e na condução do mistério, sem precisar microgerenciar volumes durante momentos de clímax.

### **2\. Funcionalidades Principais**

* **Interface Híbrida e Tátil:** O painel é dividido em duas páginas. Uma que possui reprodutores de loop contínuo gerenciam a música e o clima. E outra, uma grade de botões de disparo rápido (categorizados por tags como Tiros, Monstros, Portas, etc.), ideal para improvisações rápidas em *One-shots*.  
* **Efeito Ducking Cinematográfico:** Sempre que um som de impacto (ex: um tiro ou um rugido) é disparado no Soundboard, o volume das playlists de fundo sofre uma redução suave e automática (*ducking*). Assim que o efeito sonoro termina, a música retorna gradativamente ao seu volume original, garantindo que eventos traumáticos perfurem a tensão sonora com clareza cristalina, exatamente como em uma mixagem de cinema.  
* **Modos de Operação (Preparo vs. Ao Vivo):** Um sistema de segurança contra distrações. No **Modo Preparo** (antes da sessão), o Guardião tem acesso total a configurações complexas, montagem de playlists e testes de cadência. Ao alternar para o **Modo Ao Vivo** (durante o jogo), a interface sofre uma redução radical: painéis de edição desaparecem e apenas os controles essenciais (play, pause, disparos de soundboard e medidores visuais grandes) ficam visíveis, minimizando o risco de cliques errados no calor do momento. 

### **3\. Arquitetura e Implementação Técnica**

* **Web Audio API e Roteamento de Sinal (Ducking):** O efeito de *ducking* pode ser alcançado de duas formas no motor de áudio. A primeira é roteando o sinal das playlists através de um `DynamicsCompressorNode`, enquanto o sinal do Soundboard alimenta o *sidechain* (embora o suporte a sidechain nativo exija roteamentos específicos na Web API). A abordagem mais precisa e controlada programaticamente é a automação manual de ganho: ao disparar um efeito, o sistema utiliza `GainNode.gain.linearRampToValueAtTime` no nó mestre das playlists para reduzir o volume instantaneamente, e agenda um retorno suave ao volume original baseado na duração total do buffer do efeito sonoro disparado.  
* **Agendamento de Tempo Preciso (Scheduling):** A "Fila de Efeitos com Intenção" não deve depender de temporizadores imprecisos do JavaScript (`setTimeout` ou `setInterval`). Em vez disso, ela utiliza o relógio interno de alta precisão do motor de áudio (`AudioContext.currentTime`). O sequenciador calcula o tempo de início de cada evento da fila e agenda as chamadas `start(time)` nos *AudioBuffers* correspondentes, garantindo que a sequência rítmica dos passos ou silêncios seja impecável, mesmo que a aba do navegador sofra gargalos de renderização visual.  
* **Gestão de Interface no React:** A transição entre os modos "Preparo" e "Ao Vivo" é gerenciada por uma renderização condicional robusta no nível superior da árvore de componentes do React. Componentes de UI pesados são desmontados da DOM no Modo Ao Vivo, garantindo também um ganho de performance em máquinas mais fracas durante o jogo.

### **4\. Roadmap e Expansões Futuras**

* **Botões de "Cenas" (Aleatoric Spawning):** Transformar botões de clima estáticos em "Geradores Biômicos". Um botão de "Casa Assombrada" pode instanciar pequenos sons aleatórios (madeira estalando, vento, ratos) em intervalos de tempo imprevisíveis e posições de panorama (Pan 3D) variadas, criando um ambiente organicamente perturbador e livre de repetições evidentes. 

[image1]: <data:image/png;base64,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>