# Módulos principais

[English](core-modules.md) · **Português (Brasil)**

> Fonte: [backlog original](../archive/Backlog%20do%20Projeto%20Tenebrisona.md). Estes são os requisitos como foram escritos; o que já funciona, e o que mudou no caminho, está em [status.pt-BR.md](../status.pt-BR.md) e em [app-decisions.pt-BR.md](app-decisions.pt-BR.md).

## 1.1. Gerenciador de Investigações (Tela de Início)

*O painel de controle e a memória da sua campanha de horrores.*

**Visão Geral** O ponto de entrada do Guardião. É aqui que você organiza o estado global de suas campanhas e sessões ativas. Mais do que um simples menu, é um rastreador do declínio mental do seu grupo, permitindo gerenciar desde *one-shots* rápidas até campanhas massivas de forma centralizada.

**Ferramentas do Guardião (Funcionalidades)**

* **Organização de Aventuras:** Crie, edite e categorize suas sessões (One-shot ou Campanha).
* **Painel dos Investigadores:** Cadastre os jogadores, nomes dos personagens, status de sobrevivência e, mais criticamente, o **Nível de Sanidade Atual** de cada um.
* **Mapa Emocional da Sessão (Timeline):** O sistema cria um log automático e cronológico em segundo plano (ex: "Sanidade do grupo caiu para 40%", "Surto de Paranoia ativado", "Faixa X tocou"). Ao final, você tem um relatório do ritmo de tensão da sessão, perfeito para preparar os resumos do próximo encontro.

### Detalhamento

#### **1. Visão Geral**

O Gerenciador de Investigações atua como o centro de comando narrativo e o ponto de entrada principal do Guardião. Ele é responsável por orquestrar o estado global das aventuras ativas, garantindo que a atmosfera, o progresso e o desgaste mental dos personagens estejam sempre integrados. Mais do que um simples organizador de menus, ele é o motor de contexto que dita como o sistema de áudio deve reagir às mudanças drásticas e traumáticas da sessão.

#### **2. Funcionalidades Principais**

* **Organização de Aventuras (CRUD):** Interface completa para criar, ler, atualizar e arquivar investigações. Permite categorizar as narrativas facilmente entre aventuras curtas de "One-shot" (como *The Haunting*) e projetos de longo prazo definidos como "Campanha" (como as extensas sessões de *Masks of Nyarlathotep*).
* **Gestão de Investigadores:** Cadastro e acompanhamento do elenco da mesa, monitorando constantemente métricas essenciais como: Nome do Jogador, Nome do Personagem, Nível de Sanidade Atual e Status de Sobrevivência (Vivo, Morto ou Enlouquecido).
* **Timeline da Sessão (Mapa Emocional):** Um log cronológico que corre silenciosamente em segundo plano, registrando eventos críticos de forma automatizada. Ele captura o momento exato em que a sanidade de um investigador despenca, cruza essa informação com qual trilha sonora ou efeito ambiental estava tocando, e anota quais gatilhos de surto de loucura foram disparados. Ao final da sessão, entrega ao Guardião um "mapa emocional" da partida, excelente para analisar o ritmo da tensão e perfeitamente exportável como um resumo de sessão.

#### **3. Arquitetura e Implementação Técnica**

A separação de responsabilidades neste módulo garante uma performance robusta sem engasgos de áudio durante o jogo:

* **Armazenamento de Dados (Backend Local):** Toda a persistência de campanhas e personagens ocorre no processo *Main* do Electron, em um banco de dados **SQLite**.
* **Gerenciamento de Estado (Frontend):** No processo *Renderer*, os dados vitais da sessão, com foco central na Sanidade e no status dos investigadores, ficam em um estado global com o **Zustand**.
* **Reatividade do Áudio:** O módulo foi desenhado para agir como um controlador reativo. A arquitetura garante que, assim que a interface (UI) recebe uma alteração no estado global de sanidade, gatilhos são disparados automaticamente em direção aos nós da *Web Audio API*, reajustando dinamicamente os filtros do sistema sem que o Guardião precise manipular as abas de áudio manualmente.

#### **4. Roadmap e Expansões Futuras**

* **Integração de Fichas via VTT (Webhooks):** Implementação de uma ponte de comunicação (parser JSON ou webhooks) para sincronizar o status dos personagens com mesas virtuais (como Roll20 ou Foundry VTT). Uma perda de sanidade lançada no VTT atualiza o estado do React imediatamente, acionando as respostas de áudio de forma automatizada.
* **Exportação Avançada do Log:** Adicionar a capacidade de compilar a "Timeline da Sessão" em formatos de leitura amigáveis (Markdown ou PDF), servindo como o esqueleto do diário do Guardião ou um registro histórico direto para os jogadores relembrarem as perdas traumáticas da noite anterior.

## 1.2. Liber Azathoth (Biblioteca e Downloads) (Tela de Início)

*O grimório auditivo e repositório central da sua campanha.*

**Visão Geral** A área de gerenciamento de *assets* do Guardião. Unifique a busca de áudios externos e a organização de arquivos locais em um único ecossistema, garantindo que suas trilhas de terror e efeitos sonoros estejam sempre catalogados e prontos para o momento de tensão exato.

**Ferramentas do Guardião (Funcionalidades)**

* **Acervo Híbrido:** Importe arquivos locais rapidamente arrastando-os para a tela (*drag-and-drop*) ou busque e baixe áudios de fontes externas diretamente pelo aplicativo.
* **Edição Segura e Não-Destrutiva:** Ajuste o volume base e marque pontos de corte (tempo de início e fim) para remover silêncios indesejados e criar loops perfeitos. Tudo isso sem modificar ou danificar o arquivo original.
* **Análise Automática:** Ao importar uma faixa, o aplicativo lê instantaneamente o BPM (batidas por minuto) e o tom musical dominante. Isso prepara o terreno para que o *Mythos Meter* faça transições sonoras suaves e coerentes, evitando conflitos musicais que quebrem a imersão da mesa.

### Detalhamento

#### **1. Visão Geral**

O Liber Azathoth atua como grimório auditivo e repositório central da aplicação. Ele é o responsável direto por toda a logística de mídia: integração de serviços de streaming, ingestão local, catalogação e preparação de faixas antes que cheguem à mesa. Projetado para otimizar o tempo do Guardião, este módulo unifica a vasta biblioteca do Spotify com o arsenal de arquivos e efeitos locais do sistema em um único ecossistema. Isso garante que trilhas sonoras orquestrais e efeitos de terror imersivos estejam sempre prontos, padronizados e organizados para a narrativa.

#### **2. Funcionalidades Principais**

* **Integração Spotify API:** Área dedicada para o Guardião realizar o login com sua conta Spotify Premium. Permite pesquisar diretamente no acervo do Spotify, acessar playlists pessoais e salvar faixas (URIs) no banco de dados da campanha para uso instantâneo durante a sessão. *Planejado, e limitado pelo [ADR 0003](../adr/0003-spotify-and-local-audio.pt-BR.md).*
* **Gerenciamento Híbrido de Assets:** Suporta tanto a execução de trilhas via nuvem (Spotify) quanto a importação de arquivos locais (via *drag-and-drop* ou yt-dlp/spotdl) para efeitos sonoros pesados e trilhas que exigem manipulação extrema (o mestre escolhe se ele vai adicionar uma música nova no sistema ou um efeito sonoro).
* **Edição Não-Destrutiva e Metadados:** Controles embutidos para preparar o áudio para a sessão. Permite definir o volume base ideal para cada faixa e estabelecer pontos de corte (tempo de início e tempo de fim).
* **Análise Automática de BPM e Tom (Harmonia do Mito):** (Aplicável a arquivos locais) No momento da importação, o sistema analisa a faixa para estimar suas batidas por minuto (BPM) e seu tom musical dominante, criando uma base para *crossfades* musicalmente coerentes no Mythos Meter.

#### **3. Arquitetura e Implementação Técnica**

* **Autenticação OAuth (Backend do Electron):** O processo *Main* do Electron conduz o login e guarda os tokens. Eles nunca chegam ao *Renderer*.
* **Execução Híbrida (O Grande Desafio Técnico):** Faixas do Spotify não podem ter o áudio bruto extraído, por causa do DRM. Só os arquivos locais (One-Shots, Drones, Sussurros) passam pelos filtros de *Sanity Distortion* (Pitch Shift e Reverb), que exigem acesso total ao áudio. O plano original tocava o Spotify dentro do app, com o Web Playback SDK, e o baixava sob os sons locais; o [ADR 0003](../adr/0003-spotify-and-local-audio.pt-BR.md) o substituiu.
* **Downloads em Background:** A interface pode pedir ao processo *Main* que use o módulo `child_process` e baixe uma faixa com o `yt-dlp`.

#### **4. Roadmap e Expansões Futuras**

* **Sincronização Automática de Tomos (Spotify Playlists Sync):** Uma funcionalidade onde o Guardião cola a URL de uma playlist do Spotify e o aplicativo espelha essa estrutura no banco de dados local do Tenebrisona, pré-carregando as metainformações (capa do álbum, durações) para acesso offline à interface.
* **Pré-visualização de Ondas (Waveform UI):** Implementar um renderizador visual da onda sonora na tela de edição não-destrutiva (como o Wavesurfer.js) para arquivos locais, permitindo que o Guardião faça os cortes de tempo de início e fim visualmente, garantindo loops perfeitos.

## 1.3. Playlists e Soundboard Imersivo (Ducking) (Dentro da Investigação)

*O convés de performance dinâmica durante os clímax da sessão.*

**Visão Geral** A tela principal de execução do jogo. Projetada para fluidez absoluta, ela mescla texturas atmosféricas contínuas (chuva, drones, música de fundo) com efeitos sonoros pontuais de alto impacto. O foco é a automação narrativa: a máquina gerencia os volumes para que o Guardião foque 100% na interpretação e na história.

**Ferramentas do Guardião (Funcionalidades)**

* **Interface Híbrida:** De um lado, os reprodutores de loop contínuo (música e clima). Do outro, a grade de botões táticos (*One-Shots*) categorizados por tags (Tiros, Monstros, Portas) para improvisação rápida.
* **Efeito Ducking Cinematográfico:** Quando um som de impacto (como um tiro) é disparado, o volume da música de fundo sofre uma redução suave e automática. Assim que o efeito termina, a música retorna, garantindo que o susto seja ouvido com clareza cristalina.
* **Modo "Preparo" vs. "Ao Vivo":** Um sistema anti-distração. No *Modo Preparo*, você tem controles complexos para montar e testar playlists. No *Modo Ao Vivo* (durante o jogo), a interface é limpa radicalmente, deixando apenas botões de disparo enormes para evitar cliques errados na hora da tensão.
* **Fila de Efeitos (Sequenciador de Cenas):** Crie macros narrativas. Em vez de clicar freneticamente, prepare um bloco como: *\[Silêncio 2s\] → \[Porta Rangendo\] → \[Passos\] → \[Batida na Madeira\]*. Durante a cena, aperte apenas um botão e deixe o app fazer a coreografia sonora enquanto você narra o momento. Um passo pode aguardar a sua deixa (GO), e outro troca a Cena Contínua de fundo.

* **Cenas Contínuas:** A atmosfera de um lugar em um botão: camadas de ambiente, música, nível do Mythos e golpes sorteados de vez em quando. Fica até o Guardião encerrar ou ir para outra cena, com transição suave. O volume de cada camada vale só na cena, e no Ao Vivo dá para mexer nelas e na intensidade do conjunto até a cena acabar.
* **Transições Musicais:** Uma música dá lugar a outra no compasso, sem buraco nem salto de volume, e um véu separa os tons que não combinam. No Preparo, a playlist mostra como as faixas se encontram, ordena-as por harmonia e guarda o tempo da transição. "Parar tudo" e o Vácuo nunca esperam o compasso.
* **Repertório da Sessão:** No Preparo, o Guardião escolhe os sons, as cenas, as playlists, as vozes e os investigadores da noite; o Ao Vivo mostra só isso.

### Detalhamento

#### **1. Visão Geral**

O painel de *Playlists e Soundboard* é o convés de performance dinâmica do Guardião durante a sessão. Ele foi projetado para ser uma interface de execução fluida, mesclando texturas atmosféricas contínuas (clima, música de fundo) com efeitos sonoros pontuais de alto impacto. O grande diferencial deste módulo é a sua capacidade de automação narrativa e proteção contra erros operacionais, permitindo que o foco do mestre permaneça 100% na interpretação e na condução do mistério, sem precisar microgerenciar volumes durante momentos de clímax.

#### **2. Funcionalidades Principais**

* **Interface Híbrida e Tátil:** O painel é dividido em duas páginas. Uma que possui reprodutores de loop contínuo gerenciam a música e o clima. E outra, uma grade de botões de disparo rápido (categorizados por tags como Tiros, Monstros, Portas, etc.), ideal para improvisações rápidas em *One-shots*.
* **Efeito Ducking Cinematográfico:** Sempre que um som de impacto (ex: um tiro ou um rugido) é disparado no Soundboard, o volume das playlists de fundo sofre uma redução suave e automática (*ducking*). Assim que o efeito sonoro termina, a música retorna gradativamente ao seu volume original, garantindo que eventos traumáticos perfurem a tensão sonora com clareza cristalina, exatamente como em uma mixagem de cinema.
* **Modos de Operação (Preparo vs. Ao Vivo):** Um sistema de segurança contra distrações. No **Modo Preparo** (antes da sessão), o Guardião tem acesso total a configurações complexas, montagem de playlists e testes de cadência. Ao alternar para o **Modo Ao Vivo** (durante o jogo), a interface sofre uma redução radical: painéis de edição desaparecem e apenas os controles essenciais (play, pause, disparos de soundboard e medidores visuais grandes) ficam visíveis, minimizando o risco de cliques errados no calor do momento.

#### **3. Arquitetura e Implementação Técnica**

* **Web Audio API e Roteamento de Sinal (Ducking):** O *ducking* é uma automação manual de ganho: ao disparar um efeito, o sistema usa `GainNode.gain.linearRampToValueAtTime` no nó das playlists para reduzir o volume, e agenda um retorno suave ao volume original, baseado na duração total do efeito.
* **Agendamento de Tempo Preciso (Scheduling):** A "Fila de Efeitos com Intenção" não deve depender de temporizadores imprecisos do JavaScript (`setTimeout` ou `setInterval`). Em vez disso, ela utiliza o relógio interno de alta precisão do motor de áudio (`AudioContext.currentTime`). O sequenciador calcula o tempo de início de cada evento da fila e agenda as chamadas `start(time)` nos *AudioBuffers* correspondentes, garantindo que a sequência rítmica dos passos ou silêncios seja impecável, mesmo que a aba do navegador sofra gargalos de renderização visual.
* **Gestão de Interface no React:** A transição entre os modos "Preparo" e "Ao Vivo" é gerenciada por uma renderização condicional robusta no nível superior da árvore de componentes do React. Componentes de UI pesados são desmontados da DOM no Modo Ao Vivo, garantindo também um ganho de performance em máquinas mais fracas durante o jogo.

#### **4. Roadmap e Expansões Futuras**

* **Botões de "Cenas" (Aleatoric Spawning):** Transformar botões de clima estáticos em "Geradores Biômicos". Um botão de "Casa Assombrada" pode instanciar pequenos sons aleatórios (madeira estalando, vento, ratos) em intervalos de tempo imprevisíveis e posições de panorama (Pan 3D) variadas, criando um ambiente organicamente perturbador e livre de repetições evidentes. *Pronto, como Cenas Contínuas.*
