# Status

**Branch:** `feat/post-review-marathon`, a partir de `e16177f`. Commits: `git log e16177f..`.

## Fase 1 (defeitos críticos)

- [x] 1. Timeline com o horário real de cada evento
- [x] 2. Timeline salva ao fechar o app, com nova tentativa quando um lote falha
- [x] 3. Efeitos: limite de 10 min, cache de 256 MB e decodificação antecipada (60 s: de ~150 para ~10 ms por disparo; 300 s: de ~800 para ~9 ms)
- [ ] 4. Limitador na saída, volume geral e volume por loop
- [ ] 5. Migração com backup e erro visível de banco ilegível
- [ ] 6. Clique fora, instância única, duplicados, confirmação ao remover, Spotify legado, fundo pausado
- [ ] 7. CI, `README.md` e `CLAUDE.md`

**Próximo:** item 4, em `src/audio/AudioEngine.ts` e `src/features/soundboard/index.tsx`.
**Depois:** Fase 2 (persistência dos investigadores), 3 (tela de sessão), 4 (leitura da timeline), 5 (módulos 2.x, 1.3 e 1.2) e 6 (testes e revisão).

## Ainda quebrado

- Sanidade, fase, perícia Mythos e perda do dia ficam só na memória; não há tela para cadastrar investigadores.
- A tela de sessão (`src/features/session/`) existe, mas não tem rota.
- Loops sem corte podem ter uma pequena emenda ao recomeçar. Loops cortados de arquivos com mais de 10 min têm cerca de 0,1 s de silêncio.
- O editor de corte não mostra a onda de arquivos com mais de 10 min nem abre os que não declaram a duração.
- Se o arquivo original for movido, é preciso importar de novo.

## Teste manual no Windows

- Tocar sons, fechar o app logo em seguida e conferir que os eventos aparecem no banco.
