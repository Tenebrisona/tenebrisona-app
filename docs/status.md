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

**Próximo:** Fase 2, item 1: migração de `investigators` em `electron/services/db/migrations/index.ts`.
**Depois:** Fase 3 (tela de sessão), 4 (leitura da timeline), 5 (módulos 2.x, 1.3 e 1.2) e 6 (testes e revisão).

## Ainda quebrado

- Sanidade, fase, perícia Mythos e perda do dia ficam só na memória; não há tela para cadastrar investigadores.
- A tela de sessão (`src/features/session/`) existe, mas não tem rota.
- Loops sem corte podem ter uma pequena emenda ao recomeçar. Loops cortados de arquivos com mais de 10 min têm cerca de 0,1 s de silêncio.
- O editor de corte não mostra a onda de arquivos com mais de 10 min nem abre os que não declaram a duração.
- Se o arquivo original for movido, é preciso importar de novo.

## Bloqueado (precisa de você)

- Proteger a `main`: no GitHub, Settings > Rules > Rulesets > New branch ruleset; alvo `main`; marque *Require a pull request*, *Require status checks* (`check (ubuntu-latest)` e `check (windows-latest)`) e *Block force pushes*. Em repositório privado, exige plano pago.

## Teste manual no Windows

- Tocar sons, fechar o app logo em seguida e conferir que os eventos aparecem no banco.
