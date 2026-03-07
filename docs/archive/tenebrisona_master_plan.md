# Tenebrisona — Plano Mestre de Organização, Arquitetura e Fluxo Subagêntico

> **Objetivo deste documento:** Servir como referência canônica no **Claude Desktop (Project Knowledge)** e guia de retomada do projeto **Tenebrisona**. Ele consolida a arquitetura alvo, a organização do repositório, o modelo de trabalho com **subagentes especializados** e o plano de execução para sair de um repositório desorganizado para uma base escalável e limpa.

---

## 1. Visão Geral & Invariantes Arquiteturais

O **Tenebrisona** é uma aplicação desktop de sonoplastia dinâmica e gestão de tensão/sanidade para sessões de *Call of Cthulhu* (Electron + React + TypeScript + Tone.js / Web Audio API + SQLite + integração híbrida de áudio).

### Invariantes Não-Negociáveis (Regras de Ouro)
1. **Motor de Áudio Único (`AudioEngine` Singleton):** Nenhum módulo pode instanciar `AudioContext` ou `Tone.Context` por conta própria. Todo o áudio local trafega por 4 barramentos nomeados:
   - `ambientBus` (trilhas contínuas, chuva, drones)
   - `sfxBus` (one-shots de impacto, portas, tiros, sequenciador)
   - `voiceBus` (microfone em tempo real, presets *Profundo* e *Nyarlathotep*)
   - `madnessBus` (sussurros, zumbidos, cicatriz sonora a 1%, surtos 1d10)
2. **Estado de Jogo como Máquina de Estados Finita (FSM):** É proibido espalhar `if (sanidade < 20)` em componentes React. Limiares de sanidade (`<50%`, `<20%`, `<10%`), *Recuperação Traumática*, *Mythos Meter* (Níveis 1–3, *Vácuo*, *Eco do Mito* de 60–90s) e *Surtos de Loucura* (temporário vs. indefinido) residem exclusivamente em `src/state/`.
3. **Edição Não-Destrutiva:** Volume base, pontos de corte (trim/loop), BPM e tom musical são metadados persistidos no SQLite. Arquivos de áudio originais no disco nunca são alterados.
4. **Isolamento Electron Seguro:** Acesso a sistema de arquivos, SQLite e CLI externas (`yt-dlp`/`spotdl`) ocorre apenas no *main process* (`electron/`), exposto ao *renderer* via IPC estritamente tipado no `preload`.
5. **UI Dual (`Preparo` vs. `Ao Vivo`):** O modo *Ao Vivo* oculta configurações complexas e prioriza botões de disparo amplos, atalhos de teclado e zero distração para o Guardião.

---

## 2. Estrutura Alvo do Repositório (Vertical Slices + `.claude/`)

A organização adota **Feature-Sliced Design / Vertical Slices** para os módulos de produto, isolando o núcleo transversal (`audio/`, `state/`, `electron/`) e mantendo o contexto do Claude enxuto através de regras sob demanda.

```text
tenebrisona/
├── CLAUDE.md                          # Guia raiz ultra-conciso (<120 linhas)
├── CLAUDE.local.md                    # (gitignored) notas locais da máquina
├── .mcp.json                          # Context7 + Playwright MCP
├── .worktreeinclude                   # Copia .env para worktrees paralelos
├── .claude/
│   ├── settings.json                  # Permissões (allow/ask/deny) e hooks
│   ├── hooks/
│   │   └── protect-files.mjs          # Bloqueia edição em .env, lockfile, .git/
│   ├── rules/                         # Carregadas apenas ao tocar nos paths
│   │   ├── audio-engine.md
│   │   ├── game-state-fsm.md
│   │   └── electron-ipc.md
│   ├── skills/
│   │   └── implement-module/SKILL.md  # Checklist padrão de feature + testes
│   └── agents/                        # Subagentes especializados (contexto isolado)
│       ├── repo-architect.md          # Auditoria, migração e organização
│       ├── audio-dsp-specialist.md    # AudioEngine, Tone.js, ducking, voz
│       ├── fsm-state-engineer.md      # Máquina de estados, sanidade, surtos
│       ├── ui-live-designer.md        # React, Modo Preparo vs. Ao Vivo
│       └── qa-audio-reviewer.md       # Revisão read-only e testes
├── docs/
│   ├── product/
│   │   ├── core-modules.md            # 1.1 Investigações, 1.2 Liber Azathoth, 1.3 Soundboard
│   │   └── cthulhu-mechanics.md       # 2.1 Voz, 2.2 Sanidade, 2.3 Mythos, 2.4 Surtos, 2.5 Push Roll
│   ├── adr/
│   │   ├── 0001-audio-engine-singleton.md
│   │   ├── 0002-fsm-game-state.md
│   │   └── 0003-non-destructive-assets.md
│   ├── status.md                      # Checkpoint vivo (último avanço + próximo passo)
│   └── archive/
│       └── Backlog do Projeto Tenebrisona.md
├── electron/
│   ├── main/                          # Window lifecycle, IPC handlers, app paths
│   ├── preload/                       # ContextBridge tipado
│   └── services/                      # SQLite, metadata extractor, downloader
└── src/
    ├── audio/                         # AudioEngine singleton, buses, rampas, analyzers
    ├── state/                         # FSM explícita, transições, store global
    ├── features/
    │   ├── investigations/            # 1.1 Painel de investigadores + Timeline
    │   ├── liber-azathoth/            # 1.2 Drag-and-drop, trim, BPM/tom
    │   ├── soundboard/                # 1.3 Loops, one-shots, ducking, sequenciador
    │   ├── voice-modulator/           # 2.1 Presets + knobs de entidade
    │   ├── sanity/                    # 2.2 Degradação por limiar + recuperação
    │   ├── mythos-meter/              # 2.3 3 níveis, vácuo, eco (60–90s)
    │   ├── madness/                   # 2.4 Auto-Surto INT/1d10, cicatriz 1%
    │   └── push-roll/                 # 2.5 Segure para tensão + cima/baixo
    └── shared/                        # Tipos, tokens UI, hooks utilitários
```

---

## 3. Estratégia de Trabalho Subagêntico (Multi-Agent Orchestration)

Para evitar degradação de contexto (*context rot*) e acelerar a retomada, o desenvolvimento é dividido entre **1 Orquestrador (sessão principal)** e **5 Subagentes especializados** com escopo restrito e responsabilidade única.

| Subagente | Modo / Ferramentas | Escopo Principal | Quando Acionar |
| :--- | :--- | :--- | :--- |
| **`repo-architect`** | Read, Write, Bash | Auditoria, árvore de pastas, fatiamento de docs, `CLAUDE.md`, imports | Faxina inicial e refatorações estruturais |
| **`audio-dsp-specialist`** | Read, Edit, Bash | `src/audio/`, Tone.js, ducking, rampas suaves, *Modulador de Voz* | Implementação ou debug de áudio e DSP |
| **`fsm-state-engineer`** | Read, Edit, Bash | `src/state/`, regras de Call of Cthulhu, limiares de sanidade, 1d10 | Lógica de estado, *Mythos Meter*, *Surtos* |
| **`ui-live-designer`** | Read, Edit, MCP Playwright | `src/features/**/components`, *Modo Preparo* vs. *Ao Vivo*, atalhos | Criação/ajuste de telas e ergonomia de mesa |
| **`qa-audio-reviewer`** | **Read-only** (Read, Grep, Glob) | Auditoria de diff, vazamento de nós/listeners, múltiplos `AudioContext` | Sempre antes de commitar um módulo |

### Regras de Ouro para Orquestração
1. **Contexto Isolado:** O Orquestrador delega tarefas fechadas com critérios de aceite claros. O subagente lê apenas os arquivos do seu domínio e devolve um resumo curto.
2. **Paralelismo Seguro:** Tarefas independentes (ex.: `audio-dsp-specialist` em `src/audio/` e `fsm-state-engineer` em `src/state/`) podem rodar em paralelo usando **git worktrees** (`claude --worktree <modulo>`), desde que os contratos TypeScript em `src/shared/types/` já estejam definidos.
3. **Gate de Revisão Obrigatório:** Toda PR/branch de áudio ou estado passa pelo **`qa-audio-reviewer`** em modo somente leitura antes do merge.

---

## 4. Roadmap de Execução em Fases (MVP Pragmático)

### Fase 0 — Higiene & Arquitetura (Agora)
- Auditar repositório atual, `package.json` e código existente.
- Criar branch `chore/workspace-reorg`.
- Fatiar o `Backlog do Projeto Tenebrisona.md` em `docs/product/`, `docs/adr/` e `docs/archive/`.
- Configurar `CLAUDE.md`, `.claude/settings.json`, `.claude/rules/` e `.claude/agents/`.
- Definir contratos TypeScript centrais em `src/shared/types/` e `src/state/`.

### Fase 1 — Fundação Silenciosa (Core Técnico)
- **`AudioEngine` singleton** com os 4 barramentos (`ambientBus`, `sfxBus`, `voiceBus`, `madnessBus`) + utilitários de rampa/ducking.
- **FSM de Jogo** cobrindo estado de sessão, sanidade ponderada/individual, limiares (`<50`, `<20`, `<10`) e *Mythos Meter* (1–3, *Vácuo*, *Eco*).
- **Banco SQLite + IPC tipado** no `electron/` para salvar investigações e metadados não-destrutivos de áudio.

### Fase 2 — Core de Mesa (Módulos 1.1, 1.2, 1.3)
- **1.1 Gerenciador de Investigações:** CRUD de campanhas/one-shots, cadastro de investigadores e Timeline emocional automática.
- **1.2 Liber Azathoth:** Drag-and-drop local, trim/volume não-destrutivo e leitura de BPM/tom.
- **1.3 Soundboard & Ducking:** Loops + one-shots, ducking automático, alternância *Modo Preparo* vs. *Ao Vivo* e Sequenciador de Cenas.

### Fase 3 — Horror Cósmico (Módulos 2.1 a 2.5)
- **2.2 Sanidade Dinâmica** & **2.3 Mythos Meter** conectados diretamente à FSM e ao `AudioEngine`.
- **2.4 Surtos de Loucura:** Gatilho de INT (1d10), diferenciação temporária vs. indefinida (*cicatriz sonora* a 1%).
- **2.5 Push the Roll:** Botão de pressão contínua com resolução cima (alívio) / baixo (falha/jumpscare).
- **2.1 Modulador de Voz:** Captura de microfone no `voiceBus` com presets (*Profundo*, *Nyarlathotep*) e knobs.

---

## 5. Governança de Contexto e Sessões no Claude Desktop

- **Regra do `/clear`:** Troque de módulo = `/clear`. Nunca carregue histórico de UI dentro de uma sessão de DSP.
- **Uso de Effort:** `low` para ajustes simples de CSS/layout; `high` para arquitetura do `AudioEngine`, ducking e transições da FSM.
- **Handoff via `docs/status.md`:** Ao encerrar qualquer bloco de trabalho, atualize `docs/status.md` com no máximo 10 linhas (o que funciona, o que está quebrado, qual é o próximo comando/tarefa exata).
- **MCPs enxutos:** Mantenha apenas **Context7** (docs atualizadas de Electron, Tone.js, Zustand, SQLite) e **Playwright** (inspeção visual do renderer).

---

## 6. Prompt Mestre de Inicialização (Copiar e Colar no Claude Code / Desktop)

> Ative **Plan Mode** antes de enviar. Este prompt instrui o Claude a agir como **Orquestrador** e planejar a refatoração completa usando subagentes, sem destruir nenhum código antes da sua aprovação.

```text
Você será o **Orquestrador Técnico** do projeto **Tenebrisona** (app desktop Electron + React + TS + Tone.js/Web Audio API + SQLite para sonoplastia dinâmica de Call of Cthulhu).

Estou retomando o projeto agora e o repositório + documentos estão desorganizados. Siga o documento `tenebrisona_master_plan.md` no Project Context e priorize trabalho **subagêntico** (criando/delegando para subagentes com escopo isolado e somente o contexto necessário).

### REGRAS INICIAIS
- NÃO mova, delete ou sobrescreva nenhum arquivo de código ainda.
- Primeiro faça uma auditoria completa e me entregue um **Plano de Execução em Fases** para aprovação.

### O QUE VOCÊ DEVE FAZER AGORA (Auditoria & Planejamento)
1. **Delegue ou execute uma auditoria completa** mapeando:
   - Estrutura atual de pastas e arquivos;
   - `package.json` (scripts, dependências de Electron, React, TS, Tone.js, Zustand/Context, SQLite, Spotify SDK);
   - Todos os documentos Markdown/notas/PDFs existentes;
   - O que já está implementado de verdade vs. stubs/rascunhos/código morto frente aos módulos 1.1–1.3 e 2.1–2.5.
2. **Aponte riscos e dívidas arquiteturais atuais**, especialmente:
   - Múltiplos `AudioContext` ou áudio fora de um singleton com os 4 barramentos (`ambientBus`, `sfxBus`, `voiceBus`, `madnessBus`);
   - Condicionais de sanidade/surtos fora de uma FSM explícita;
   - Segredos (`.env`), bancos SQLite ou áudios locais rastreados no Git.
3. **Proponha a reorganização em uma nova branch (`chore/workspace-reorg`)** com:
   - Árvore final seguindo Vertical Slices (`electron/`, `src/audio/`, `src/state/`, `src/features/`, `src/shared/`);
   - Fatiamento do `Backlog do Projeto Tenebrisona.md` em `docs/product/`, `docs/adr/`, `docs/status.md` e `docs/archive/`;
   - Criação/ajuste de `CLAUDE.md`, `.claude/settings.json`, `.claude/hooks/protect-files.mjs`, `.claude/rules/*.md` e os 5 subagentes em `.claude/agents/` (`repo-architect`, `audio-dsp-specialist`, `fsm-state-engineer`, `ui-live-designer`, `qa-audio-reviewer`).
4. **Quebre a execução em commits atômicos (Conventional Commits)**, indicando claramente qual subagente executará cada tarefa e quais tarefas podem rodar em paralelo via git worktrees.
5. **Finalize listando os 3 próximos passos imediatos** para eu aprovar e iniciarmos a execução.
```