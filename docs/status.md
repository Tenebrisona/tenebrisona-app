# Status

**Branch:** `feat/post-review-marathon`, a partir de `e16177f`. Commits: `git log e16177f..`.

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
- [x] Modulador de Voz (2.1): tom, borbulho, eco estéreo e ajustes. Um nivelador traz a fala de um microfone fraco (-40 dB) para cerca de -18 LUFS nas quatro vozes (era -42 no Profundo); a aba Voz tem volume próprio e medidor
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

## Decisões

- O Eco do Mito dura 3 s, e não os 60 a 90 s do requisito original: na mesa, o nível anterior parecia não acabar.

- O Vácuo também cala as falas gravadas; só a voz ao vivo e o zumbido continuam.
- Com uma mudança de investigador por salvar, nenhuma investigação abre: reler o banco a perderia.
- O investigador escolhido no Ao Vivo continua escolhido mesmo fora de jogo, para a perda não ir a outra pessoa.
- Soltar o botão de Forçar a Rolagem mantém o suspense; os botões, o sinal no cabeçalho ou "Parar tudo" encerram.
- O Ao Vivo não tem botão de saída: sai-se pelo Preparo, para um clique perdido não encerrar a sessão.
- O microfone fecha 50 ms depois do clique, para a voz sumir sem estalo.
- O clarão do letreiro e a névoa da tela inicial são exceções do `DESIGN.md`; o detector as aponta em `dist-react/`.

## Para você decidir

- Os atalhos de uma tecla não podem ser desligados (WCAG 2.1.4, nível A). Exige uma opção nova em Configurações.
- A música não abaixa quando o Guardião fala ao microfone. Não estava nos requisitos.
- O instalador sai como `tenebrisona-app` 0.0.0, sem assinatura. Trocar o nome do produto muda a pasta dos dados, então exige migrar o banco.
- Não há como desfazer uma perda de Sanidade; hoje se corrige com "Ganhar" ou "Editar".

## Ainda quebrado

- Loops sem corte podem ter uma pequena emenda ao recomeçar. Loops cortados de arquivos com mais de 10 min têm cerca de 0,1 s de silêncio.
- O editor de corte não mostra a onda de arquivos com mais de 10 min nem abre os que não declaram a duração.
- Interface (P2 e P3): no Ao Vivo em 800x600, nomes de investigadores com mais de duas linhas aparecem cortados na lista (inteiros no bloco de perda); o cabeçalho do Preparo usa duas linhas abaixo de 1248 px; na linha do tempo, picos de tensão vizinhos demais para o numeral ficam sem ele.
- Cada início de loop deixa cerca de 0,1 MB na memória: o Chromium não libera o nó de áudio. Trezentos inícios somaram 29 MB.
- Os tempos por nível na linha do tempo incluem as pausas da sessão.
- Se o arquivo original for movido, é preciso importar de novo.
- BPM e tom só foram conferidos em sinais sintetizados: acima de ~155 BPM sai a metade, e bateria lenta pode sair em dobro.
- E2E em Linux: 76 de 85 passam no Docker; as 9 falhas não foram investigadas e o job `e2e-linux` fica vermelho sem bloquear o merge. Docker, CI e release: [devops.md](devops.md).

## Bloqueado (precisa de você)

- Proteger a `main`: no GitHub, Settings > Rules > Rulesets > New branch ruleset; alvo `main`; marque *Require a pull request*, *Require status checks* (`check (ubuntu-latest)` e `check (windows-latest)`) e *Block force pushes*. Em repositório privado, exige plano pago.

## Teste manual no Windows

Nada abaixo foi verificado: os testes simulam a janela de salvar e o microfone, e rodam sem som.

1. `npm run dist:win`: instalar `dist/tenebrisona-app Setup 0.0.0.exe`, abrir, importar um som, fechar, reabrir e desinstalar. Sem assinatura digital, o Windows pode avisar que o editor é desconhecido.
2. Exportar a linha do tempo pela janela de salvar do Windows, em Markdown e JSON.
3. Arrastar arquivos do Explorador para o Liber Azathoth.
4. Ouvir: faixas de Sanidade, Vácuo (com fala gravada e com microfone), os níveis I a III, Forçar a Rolagem duas vezes seguidas e a emenda dos loops.
5. Microfone real: as quatro vozes, altas e sem microfonia com o volume da voz em 100%; fechar no meio de uma fala, sem estalo; desconectar o aparelho com ele aberto.
6. Escala do Windows em 125% e 150%, na placa de vídeo da mesa: textos, animação do menu e Ao Vivo sem corte.
7. Deixar uma cena rodando com o app minimizado por mais de 2 minutos.
8. Tocar sons, fechar o app logo em seguida e conferir a linha do tempo.
9. Percorrer Preparo e Ao Vivo com o Narrador.
