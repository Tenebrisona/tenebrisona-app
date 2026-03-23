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
- [x] Modulador de Voz (2.1): tom, borbulho, eco estéreo e ajustes
- [x] BPM e tom (1.2): automáticos ao importar, com correção à mão e sugestão de músicas que combinam no Preparo
- [ ] Playlists e cenas (1.3): código na branch **local** `wt/scenes` (`8441dce`, em `.claude/worktrees/`), **sem juntar**. Uma cópia do e2e passou em 5 de 11: reordenar com Enter falha e derruba os testes de tocar; outras 3 falhas não foram examinadas

**Próximo:** corrigir `wt/scenes` até `e2e/scenes.e2e.mjs` passar, juntar e rodar `npm run e2e` inteiro. Pendências dela: o modal de remover som não avisa que ele sai das cenas; cancelar uma cena deixa ligado o Vácuo que ela abriu.
**Depois:** Fase 6 (testes e revisão).

## Ainda quebrado

- Loops sem corte podem ter uma pequena emenda ao recomeçar. Loops cortados de arquivos com mais de 10 min têm cerca de 0,1 s de silêncio.
- O editor de corte não mostra a onda de arquivos com mais de 10 min nem abre os que não declaram a duração.
- Se o arquivo original for movido, é preciso importar de novo.
- BPM e tom só foram conferidos em sinais sintetizados: acima de ~155 BPM sai a metade, e bateria lenta pode sair em dobro.

## Bloqueado (precisa de você)

- Proteger a `main`: no GitHub, Settings > Rules > Rulesets > New branch ruleset; alvo `main`; marque *Require a pull request*, *Require status checks* (`check (ubuntu-latest)` e `check (windows-latest)`) e *Block force pushes*. Em repositório privado, exige plano pago.

## Teste manual no Windows

- Exportar a linha do tempo pela janela do Windows (os testes simulam a janela).
- Ouvir as mudanças de Sanidade, o Vácuo e a voz com microfone real (os testes usam um simulado).
- Tocar sons, fechar o app logo em seguida e conferir que os eventos aparecem no banco.
