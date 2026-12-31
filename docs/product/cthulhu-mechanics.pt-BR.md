# Mecânicas de Call of Cthulhu

[English](cthulhu-mechanics.md) · **Português (Brasil)**

> Fonte: [backlog original](../archive/Backlog%20do%20Projeto%20Tenebrisona.md). O que já funciona está em [status.pt-BR.md](../status.pt-BR.md).

## 2.1. Modulador de Voz do Guardião (Chamado) (Dentro da Investigação)

*Incorpore as entidades do Mito com a sua própria voz em tempo real.*

**Visão Geral** Uma ferramenta de interpretação para NPCs e monstros. Capta a voz do mestre pelo microfone, aplica processamento de áudio ao vivo e a devolve pelos alto-falantes da mesa completamente distorcida, garantindo imersão total ao interpretar criaturas inumanas.

**Ferramentas do Guardião (Funcionalidades)**

* **Presets de Entidades do Mito:** Configurações pré-salvas. O preset "Profundo" (Deep One) simula uma voz borbulhante e submersa, enquanto "Nyarlathotep" faz sua voz ecoar estereofônicamente de todos os cantos da sala.
* **Knobs de Personalidade:** Personalize o monstro na hora. Ajuste rapidamente 2 a 3 parâmetros (como "Profundidade do Eco" ou "Velocidade do Borbulho") sem sair do preset base, criando variações vocais para diferentes cultistas ou deuses.

## 2.2. Controle de Sanidade (Sanity Distortion) (Dentro da Investigação)

*A trilha sonora enlouquece junto com os investigadores.*

**Visão Geral** Um sistema de degradação auditiva amarrado ao estado mental dos personagens. Conforme a sanidade da mesa desaba, a música que os jogadores estão ouvindo sofre distorções severas e progressivas, envolvendo o ambiente físico no mesmo pânico que os personagens sentem.

**Ferramentas do Guardião (Funcionalidades)**

* **Sanidade Ponderada:** O sistema calcula uma média da mesa, mas você pode ativar a degradação baseado na sanidade individual de quem está pior.
* **Comportamento por Limiar:**
  * Abaixo de 50: A música desafina levemente e ganha um eco persistente.
  * Abaixo de 20: A música falha como um disco arranhado e pequenos sussurros aleatórios surgem no fundo.
* **Isolamento Acústico (Ataque de Pânico):** Quando a sanidade cai abaixo de 10, a música principal sofre um abafamento extremo (como estar debaixo d'água), enquanto os "sussurros" ficam agudos e limpos, soando como se estivessem dentro da cabeça do jogador.
* **Recuperação Traumática:** Quando os investigadores recuperam sanidade, a música não volta ao normal imediatamente. Ela hesita e "tenta" se recuperar lentamente, refletindo a dificuldade de curar um trauma real.

## 2.3. O Medidor de Tensão do Mito (Mythos Meter) (Dentro da Investigação)

*O controle de batimentos cardíacos da sua narrativa.*

**Visão Geral** Um controlador de 3 estágios desenhado para escalar o perigo de uma cena investigativa sem interromper a música ou causar cortes abruptos. A tensão sonora cresce organicamente de forma imperceptível até explodir em um encontro.

**Ferramentas do Guardião (Funcionalidades)**

* **Escalada em 3 Níveis:**
  * *Nível 1:* Ambiente investigativo normal.
  * *Nível 2:* Adicionar um "drone" (zumbido) grave contínuo e perturbador.
  * *Nível 3 (Encontro):* Insere batimentos cardíacos opressivos sobre uma ambiência escura, que toma o lugar do drone. As batidas industriais saíram em 24/12/2026, a pedido do Guardião.
* **Transições Perfeitas:** O aplicativo ajuda você a escolher músicas em tons musicais compatíveis na *Liber Azathoth*, para que os Níveis entrem sem gerar uma cacofonia dissonante acidental.
* **Gatilho de "Vácuo" (Drop to Silence):** Com um atalho, passe do caos do Nível 3 para o silêncio absoluto instantaneamente (deixando apenas um zumbido quase inaudível). Perfeito para o microssegundo antes do monstro atacar.
* **Eco do Mito:** Ao diminuir a tensão (fugir do monstro), o áudio pesado do nível anterior some em 3 segundos. O recuo de 60 a 90 segundos foi abandonado em 23/12/2026: na mesa, parecia que o nível anterior nunca tinha acabado.

## 2.4. Gatilhos de "Surtos de Loucura" (Madness) (Dentro do Controle de Sanidade)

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

## 2.5. Efeito de Suspense para "Forçar a Rolagem" (Push the Roll) (Dentro da Investigação)

*O som da aposta mais perigosa do jogo.*

**Visão Geral** A mecânica de áudio baseada no conceito clássico do sistema (Forçar a Rolagem). Transforma o momento de rolar os dados novamente, correndo risco de morte, em uma escalada de tensão palpável para todos na sala.

**Ferramentas do Guardião (Funcionalidades)**

* **Interação Contínua (Segure para a Tensão):** Pressione e segure o botão enquanto o jogador balança os dados nas mãos. A música abaixa e um batimento cardíaco com respiração ofegante começa a subir de volume e velocidade continuamente.
* **A Resolução da Rolagem:** Ao soltar o botão para cima (Sucesso), os batimentos dissipam em um acorde de alívio suave. Soltar para baixo (Falha) silencia a sala e dispara um *jumpscare* violento ou um sino fúnebre.

## 2.6. Maestro de Perseguição (Chase Mode) (Dentro da Investigação)

*O som de quem corre com algo atrás.*

**Visão Geral** As perseguições do capítulo 7 do Livro do Guardião viram uma trilha que reage à distância. O Guardião só diz o que aconteceu na mesa; o app acelera, aproxima e encerra.

**Ferramentas do Guardião (Funcionalidades)**

* **Distância na rota (1 a 5):** de 5 (Distante) a 1 (Na nuca). Quanto menor, mais rápido o pulso (de 108 a 172 BPM), mais aberto o som do perseguidor e mais perto ele gira em volta da mesa.
* **Papéis:** na Fuga, os investigadores correm; na Caçada, perseguem. Um tropeço sempre prejudica os investigadores: encurta a distância na Fuga e aumenta na Caçada, se a opção "Tropeço e barreira também mudam a distância" estiver ligada.
* **Terrenos:** A pé, Veículo 1920, Subterrâneo e Cósmico, cada um com o seu pulso, o seu perseguidor e os seus golpes.
* **Barreiras e perigos:** "Tropeço / Perigo" baixa o ambiente por 220 ms e bate; "Superou Barreira" dá um impulso sem cortar a música.
* **Música:** manter a da cena, tocar uma playlist ou uma faixa, escolhida no Preparo e guardada na investigação.
* **Desfechos:** "Escaparam" devolve em 3 s a música e o nível do Mito de antes. "Capturados" corta em 40 ms, golpeia e leva ao nível 3. Cancelar e "Parar tudo" encerram em 0,4 s, sem golpe.

## Regras de referência (7ª edição)

Resumo conferido no Livro do Guardião, p. 155 a 157. Vale mais que o texto acima quando os dois divergirem.

- **Sanidade é em pontos, não em porcentagem.** O máximo é 99 menos a perícia Mythos de Cthulhu. Os limiares de 50, 20 e 10 do app são uma escolha de design, não uma regra do livro.
- **Insanidade temporária:** perda de 5 ou mais pontos de uma única fonte leva a um teste de INT. Se o teste **passar**, o investigador fica insano por 1D10 horas. Se falhar, a memória é reprimida.
- **Insanidade indefinida:** perda de um quinto ou mais da Sanidade **atual** em um "dia" de jogo, definido pelo Guardião.
- **Insanidade permanente:** Sanidade 0. O investigador deixa de ser personagem jogador.
- **Insanidade latente:** depois do acesso e até a recuperação, qualquer nova perda traz outro acesso, sem teste de INT.
- **Acesso de loucura:** é a primeira fase dos dois casos e dura 1D10 rodadas em tempo real. Durante o acesso, o investigador não perde mais Sanidade.
- **À beira da morte** (p. 120 a 122): com 0 pontos de vida e um ferimento grave, teste de CON ao fim de cada rodada, e uma falha mata. Só Primeiros Socorros estabiliza. Estabilizado, o teste é a cada hora, uma falha traz a morte de volta para perto, e a Medicina encerra o risco.
- **Fase de desenvolvimento** (p. 94, 95 e 164 a 169), por mês de jogo:

| O que se faz | Rolagem | Resultado |
|---|---|---|
| Recompensa | Dados do Guardião | Soma na Sanidade |
| Perícia em 90% | 2D6 | Soma na Sanidade |
| Cuidado particular | 1D100: até 95, progresso | +1D3 e teste de Sanidade, que encerra a insanidade indefinida. De 96 a 100, −1D6 |
| Internação | 1D100: até 50, ou de 5 a 95 como o Guardião decidir | Igual ao cuidado particular. Acima do progresso e até 95, nada |
| Psicoterapia | Psicanálise de quem trata | +1D3. Num desastre, −1D6 |
| Autoajuda | Sanidade, com dado de bônus na conexão-chave | +1D6, ou −1. Com a conexão-chave, passar encerra a insanidade indefinida, e falhar perde a conexão |

Decisões do app, onde o livro não define:

- O quinto é comparado sem arredondar, com a Sanidade do início do dia: com 44, é preciso perder 9.
- Se uma perda atinge o quinto do dia, a insanidade é indefinida direto, sem pedir INT.
- "Abaixo de 50" exclui o 50: 50 ainda é normal. O mesmo vale para 20 e 10.
- Mortos e permanentemente insanos não entram no valor do grupo.
- Uma correção de valor pelo Guardião não causa surto e recomeça a contagem do dia.
- O som de um surto dura até o Guardião encerrá-lo, e não 1D10 rodadas: abre com um golpe, deforma a trilha e segue com outros sons curtos, com espera sorteada entre os dois limites do surto. O que abre um surto, como a queda do Desmaio, não se repete nele. Com vários surtos, o mais novo decide a trilha, e a mesa nunca ouve mais de dois golpes ao mesmo tempo.
- Cada surto pode ter músicas do Guardião, que entram no lugar da trilha e se repetem até o fim dele. Sem uma, o surto deforma a trilha que já toca.
- Entrar na sessão no meio de um surto, ou desmarcar "Morto", devolve a deformação e os golpes seguintes, sem o golpe de abertura.
- "Parar tudo" cala os surtos e a tensão daquele momento até haver um novo, também quando é o passo de uma cena. Sair da sessão e voltar os traz de volta.
- O Vácuo segura os golpes; a pausa da sessão não muda o som.
- Um abalo é a perda de 1 a 4 pontos. Um trauma é a de 5 ou mais de uma vez, a que completa um quinto do dia ou a que leva à insanidade permanente. Depois que o quinto já foi atingido, uma perda pequena no mesmo dia volta a ser um abalo.
- A forma padrão de cada surto está abaixo. O ritmo leva a espera de um limite ao outro em 2 minutos, sempre com um pouco de sorteio.

| Surto | Começo | Depois | Primeira espera | Intervalo | Ritmo |
|---|---|---|---|---|---|
| Amnésia | Caixinha de música ou vazio | Relógio, zumbido, sussurros, vazio | 10 s | 14–40 s | Espaça |
| Deficiência psicossomática | Zumbido no ouvido | Falta de ar, tremor, zumbido | 8 s | 12–26 s | Irregular |
| Violência | Móveis quebrando ou golpe | Coração, rosnado, metal | 6 s | 8–20 s | Irregular |
| Paranoia | Porta | Passos, sussurros | 12 s | 15–45 s | Irregular |
| Pessoa significativa | Soluço | Choro distante, violino, vento | 10 s | 16–36 s | Irregular |
| Desmaio | A queda, uma vez | Respiração e coração | 5 s | 9–24 s | Espaça |
| Fuga em pânico | Porta escancarada | Corrida, fôlego | 5 s | 8–18 s | Acelera |
| Histeria | Vidro quebrando | Risos, choro, vozes | 6 s | 9–24 s | Irregular |
| Fobia | Susto de cordas ou piano | Arranhões, outro susto | 8 s | 12–32 s | Acelera |
| Mania | Sussurros ou pulso | Escrita, relógios, pulso | 6 s | 7–24 s | Acelera |

| 1D10 | Acesso em tempo real (Tabela VII) |
|---|---|
| 1 | Amnésia |
| 2 | Deficiência psicossomática (cegueira, surdez ou perda de membro) |
| 3 | Violência |
| 4 | Paranoia |
| 5 | Pessoa significativa |
| 6 | Desmaio |
| 7 | Fuga em pânico |
| 8 | Histeria |
| 9 | Fobia |
| 10 | Mania |
