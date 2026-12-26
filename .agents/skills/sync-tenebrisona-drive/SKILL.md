---
name: sync-tenebrisona-drive
description: Sincroniza a Central de Documentação do Tenebrisona no Google Drive (Hub Mestre, PRD, SAD, ADRs, Design System, Changelog/Snapshots, Audio Pack, QA, Planilhas e Slides) com o estado real do repositório local, do GitHub e do Tenebrisona-AudioPack. Use ao fechar uma fase, mergear uma branch, publicar uma nova versão ou auditar divergências entre docs/status.md e o Drive.
---

# Sync Tenebrisona Drive

Skill oficial de manutenção da **Central de Documentação do Tenebrisona** no Google Drive.

## 1. Mapa Oficial de IDs & URLs no Google Drive

- **Google Drive Project (referência):** `1M9drKDvdQdta9FiN5VPoApXZr8p8cgE` — https://drive.google.com/drive/project/1M9drKDvdQdta9FiN5VPoApXZr8p8cgE
- **Pasta Raiz (`Tenebrisona — Central de Documentação`):** `1TKYW12tiiVlMb3tavDpj4Wj90Q58QeFl` — https://drive.google.com/drive/folders/1TKYW12tiiVlMb3tavDpj4Wj90Q58QeFl

*(Nota: a Drive API v3 retorna `403 parentNotAFolder` ao criar itens diretamente dentro de `application/vnd.google-apps.project`, portanto toda a árvore vive na pasta raiz acima e pode ser adicionada ao Project pela UI do Google Drive.)*

### Pastas (`00` a `99`)

| Pasta | Folder ID | URL |
|---|---|---|
| `00 — Hub Mestre` | `1oHIODTn66ZjFMk7rwoKfpXZ7T7PcSXz6` | https://drive.google.com/drive/folders/1oHIODTn66ZjFMk7rwoKfpXZ7T7PcSXz6 |
| `01 — Produto & Backlog` | `1_mdlSpp9R2lqKelC5DNe1lf2vp9psat3` | https://drive.google.com/drive/folders/1_mdlSpp9R2lqKelC5DNe1lf2vp9psat3 |
| `02 — Arquitetura & Engenharia` | `1vG5tSR-30nQea3nuMvTtRYCkVYHsZP_7` | https://drive.google.com/drive/folders/1vG5tSR-30nQea3nuMvTtRYCkVYHsZP_7 |
| `03 — Design System, UX & Interfaces` | `1qYqBnzsyk_bAFykbvH1_itGK5HlOM2ld` | https://drive.google.com/drive/folders/1qYqBnzsyk_bAFykbvH1_itGK5HlOM2ld |
| `03.2 — Capturas & Assets Visuais` | `1ClbofHBpMHWt2qxtek7FWIZWEGVYfm0I` | https://drive.google.com/drive/folders/1ClbofHBpMHWt2qxtek7FWIZWEGVYfm0I |
| `04 — Versões, Releases & Estados Históricos` | `1OsZGpmZkZTMdS05wDEPhi_KHKmRpq2Pi` | https://drive.google.com/drive/folders/1OsZGpmZkZTMdS05wDEPhi_KHKmRpq2Pi |
| `04.2 — Snapshots de Estado` | `1kKerHwpQZzOvYfu8A_P4fE3ezSQ9et6C` | https://drive.google.com/drive/folders/1kKerHwpQZzOvYfu8A_P4fE3ezSQ9et6C |
| `05 — Sound Design, Audio Pack & Licenças` | `123wAGhXo-hMZIzYMPjf__HbqpWas_B9f` | https://drive.google.com/drive/folders/123wAGhXo-hMZIzYMPjf__HbqpWas_B9f |
| `06 — Qualidade, Testes & Operação` | `19RGlSqh4WyBngqgus0RFDmFzPz09aLAm` | https://drive.google.com/drive/folders/19RGlSqh4WyBngqgus0RFDmFzPz09aLAm |
| `07 — Apresentação Executiva` | `1L7-H1MVbVKc7ASkzO5jly2cocrX1BCi-` | https://drive.google.com/drive/folders/1L7-H1MVbVKc7ASkzO5jly2cocrX1BCi- |
| `99 — Arquivo & Histórico` | `1U6udkcSvmNFpoTgHACMiLZnY2DgV1oCK` | https://drive.google.com/drive/folders/1U6udkcSvmNFpoTgHACMiLZnY2DgV1oCK |

### Google Docs (Pageless + Document Tabs)

| Código | Documento | Doc ID | Tab IDs | URL |
|---|---|---|---|---|
| `TNB-HUB-000` | `00 — TENEBRISONA \| Hub Mestre & Índice Vivo` | `1GZSNNcWDigGEycqg-cqD58TNIcW0UBmBNWUbatEMGW8` | `Hub Mestre`: `t.0` | https://docs.google.com/document/d/1GZSNNcWDigGEycqg-cqD58TNIcW0UBmBNWUbatEMGW8/edit |
| `TNB-PRD-001` | `01.1 — Visão de Produto & PRD Completo (Módulos 1.1 a 2.5)` | `1cRSK2Q6I7rCl37JvJF2SGrCBLIQsK409tH-JDUY4lTo` | `Visão & Persona`: `t.0`, `Core App (1.1–1.3)`: `t.x0pcpy60q1c8`, `Mecânicas CoC (2.1–2.5)`: `t.7o8d0d51mf09`, `Keeper Console UX`: `t.bumtyikauu2i`, `Futuro & Moonshots`: `t.p69k25ndyr1g` | https://docs.google.com/document/d/1cRSK2Q6I7rCl37JvJF2SGrCBLIQsK409tH-JDUY4lTo/edit |
| `TNB-ARCH-001` | `02.1 — Documento de Arquitetura de Software (SAD)` | `1jWyizth3rpimiY00S2ft5mxLtSb8WXz8j-vMzmtQ18U` | `Visão Geral & Camadas`: `t.0`, `AudioEngine & DSP`: `t.fj0uamud7vpt`, `FSM & Regras de Jogo`: `t.wxtunpkq73u7`, `Modelo SQLite & Migrações`: `t.ds6lg7rajwg5`, `Contrato IPC & Segurança`: `t.p9pi8e3raofm`, `DevOps, CI/CD & Docker`: `t.1s4ynn6gba1p` | https://docs.google.com/document/d/1jWyizth3rpimiY00S2ft5mxLtSb8WXz8j-vMzmtQ18U/edit |
| `TNB-ADR-001` | `02.2 — Registro Consolidado de ADRs` | `1LxmyvgFh-Ukkxhw1Q17XCE4kq2mXCIn8eN5tQE8EC6A` | `Índice de ADRs`: `t.0`, `ADR-0001 AudioEngine`: `t.qt3glrf3vmxp`, `ADR-0002 FSM`: `t.lkbeyxx3liqv`, `ADR-0003 Spotify`: `t.vhfdudypth1e`, `ADR-0004 Docker & CI`: `t.3xlk4292hl04`, `ADRs Propostos`: `t.yz5aqq9n6rof` | https://docs.google.com/document/d/1LxmyvgFh-Ukkxhw1Q17XCE4kq2mXCIn8eN5tQE8EC6A/edit |
| `TNB-UX-001` | `03.1 — Design System, Identidade Visual & Auditoria de Telas` | `1KlmfJBnCajXzDpcUfxMwFypWo5NCDmHDRlD7zKUjnZg` | `Identidade & Tokens`: `t.0`, `Galeria de Telas`: `t.qsl91fraohaj`, `Acessibilidade & i18n`: `t.vgr6a55qx02j` | https://docs.google.com/document/d/1KlmfJBnCajXzDpcUfxMwFypWo5NCDmHDRlD7zKUjnZg/edit |
| `TNB-REL-001` | `04.1 — Changelog Vivo & Linha do Tempo de Versões` | `1YzkZDdjujM4xEFQeBjwMx1gGHWbIU_dj4bFqrn7VyVI` | `Índice & Checklist`: `t.0`, `v0.0.0 (e16177f)`: `t.fsxgzm6lfedk`, `v0.1.0 (main)`: `t.lu6y16at7kp3`, `v0.1.0+ (marathon)`: `t.lnekmv8d7pgm` | https://docs.google.com/document/d/1YzkZDdjujM4xEFQeBjwMx1gGHWbIU_dj4bFqrn7VyVI/edit |
| `TNB-SNAP-20261223` | `2026-12-23 — Snapshot docs-status (main 0516dd1 + marathon 807cfed)` | `18j70LyiIw_iYSRXzExedvvPhXRTQZlDWCftFDDibzSI` | `Snapshot docs-status`: `t.0` | https://docs.google.com/document/d/18j70LyiIw_iYSRXzExedvvPhXRTQZlDWCftFDDibzSI/edit |
| `TNB-AUD-001` | `05.1 — Catálogo de Sound Design, Specs DSP & Créditos` | `1Il75mhqY0MkDJ8tN6O03VRJLJwt-f0Vty8koOC1bokA` | `Visão Geral & Slots`: `t.0`, `Specs DSP & Gates QA`: `t.fosav1d2x7g7`, `Licenças & Créditos`: `t.87boroqdb29l` | https://docs.google.com/document/d/1Il75mhqY0MkDJ8tN6O03VRJLJwt-f0Vty8koOC1bokA/edit |
| `TNB-QA-001` | `06.1 — Plano de QA, Suíte E2E & Runbook Windows` | `1aAOT_crpXCY_unQOUEKQnq2LG-sQHVBiQ1EIzDV8_b0` | `Suíte & Métricas`: `t.0`, `Runbook Windows 11`: `t.3i1fxmibx9w5`, `Checklist Manual Windows`: `t.45jmq3qn4wy7` | https://docs.google.com/document/d/1aAOT_crpXCY_unQOUEKQnq2LG-sQHVBiQ1EIzDV8_b0/edit |
| `TNB-ARC-000` | `99.0 — Índice do Arquivo Histórico (SOMENTE LEITURA)` | `1G1Ukp7lUJ2F3CKX3U-tRpyuZ-Tzj5XrU_-NB-8K5qYY` | `Índice Arquivo`: `t.0` | https://docs.google.com/document/d/1G1Ukp7lUJ2F3CKX3U-tRpyuZ-Tzj5XrU_-NB-8K5qYY/edit |

### Google Sheets (locale `pt_BR` — usar `;` nas fórmulas)

| Código | Planilha | Spreadsheet ID | Abas (Sheet ID) | URL |
|---|---|---|---|---|
| `TNB-TRK-001` | `01.2 — Backlog Mestre, Roadmap & Controle de Versões` | `1-9pBDg6SR9pDFNzPaxa_gG_HWebCMWDCmSmCqn1ttpQ` | `Dashboard`: `0`, `Backlog Funcional`: `2006541735`, `Bugs & Dívida Técnica`: `301924317`, `Decisões Pendentes`: `513950092`, `Matriz de Versões`: `1156648065` | https://docs.google.com/spreadsheets/d/1-9pBDg6SR9pDFNzPaxa_gG_HWebCMWDCmSmCqn1ttpQ/edit |
| `TNB-AUD-002` | `05.2 — Matriz de Áudios, QA & Licenças` | `17t1NNi9Lc38qHDXSfQm6LZs3gT-8ZIDHQbefDoCO8tc` | `Resumo QA`: `0`, `Catálogo 26 Áudios`: `284789492` | https://docs.google.com/spreadsheets/d/17t1NNi9Lc38qHDXSfQm6LZs3gT-8ZIDHQbefDoCO8tc/edit |

### Google Slides & Legado Preservado

| Código | Item | ID | URL |
|---|---|---|---|
| `TNB-DECK-001` | `07.1 — Tenebrisona \| Pitch Técnico, Arquitetura & Showcase` (10 slides) | `1qtix4fBaNuD_TgWygnhrp31xPTbXK6a24QB_27wwRlk` | https://docs.google.com/presentation/d/1qtix4fBaNuD_TgWygnhrp31xPTbXK6a24QB_27wwRlk/edit |
| `LEGADO-ORIG` | `Backlog do Projeto Tenebrisona` (original intacto, 2026-03) | `1lFaUjpErIAXDgeeA9DV_RFpK4j_xkrdiXtJhvwU-FB0` | https://docs.google.com/document/d/1lFaUjpErIAXDgeeA9DV_RFpK4j_xkrdiXtJhvwU-FB0/edit |
| `LEGADO-COPY` | `[ARQUIVO — NÃO EDITAR] Backlog do Projeto Tenebrisona (Legado 2026-03)` | `1T5ubTBoldwBZB6poYhWbyT5J4ya1xhwFNdfqVI3CL8g` | https://docs.google.com/document/d/1T5ubTBoldwBZB6poYhWbyT5J4ya1xhwFNdfqVI3CL8g/edit |

## 2. Modelo Editorial Obrigatório (Todo Google Doc)

1. **Cabeçalho de Controle (tabela 7 colunas no topo):** `Código do Doc | Versão do Doc | Versão do App / Commit Ref | Status | Última Atualização | Responsável | Hub Mestre`.
2. **Resumo Executivo:** blockquote/callout de 3–5 linhas dizendo o que o documento decide, para quem serve e qual é a fonte de verdade no código.
3. **Corpo estruturado:** H1/H2/H3 com IDs rastreáveis (`REQ-1.1.01`, `ADR-0001`, `BUG-001`). **Nunca** usar links `file:///`, **nunca** usar LaTeX (`$...$`), **nunca** usar SVG (apenas PNG).
4. **Rodapé:** tabela `Histórico de Revisões` (`Data | Versão | Commit / Ref | Resumo da Mudança`) + `Documentos Relacionados` com URLs `https://`.
5. **Regra para atualizar abas de Google Docs:** use `gdocs mutate batch DOC_ID --md-file <arquivo.md> --tab <TAB_ID> --replace-all --auto-fit-tables --ignore-sharing-checks` (evita bug de índice do `import-md --update --tab`). Para imagens PNG, use `gdocs mutate insert-image-from-file DOC_ID <png> --tab <TAB_ID> --after "<título>"` (sem `--alt-description` enquanto a API retornar erro de suggestion mode).
6. **Regra para Google Sheets (`pt_BR`):** use ponto-e-vírgula (`;`) como separador de argumentos em fórmulas (`=COUNTIF(A2:A100;"OK")`, `=IF(B6>0;B7/B6;0)`). Sempre releia a aba de Dashboard/Resumo após editar para confirmar **zero** `#ERROR!`, `#REF!`, `#NAME?` ou `#VALUE!`.

## 3. Procedimento de Sincronização (a cada nova fase ou release)

1. **Ler fontes reais:**
   - `C:\Users\jerin\Tenebrisona`: `package.json`, `docs/status.md`, `docs/devops.md`, `docs/adr/*.md`, `electron/services/db/migrations/index.ts`, `src/shared/types/ipc.ts`, `git log --oneline -n 20`, `git branch -a`.
   - `C:\Users\jerin\Downloads\Tenebrisona-AudioPack`: `processed/manifest.json`, `processed/QA_REPORT.md`, `CREDITS.md` (se o pack foi remasterizado).
2. **Atualizar somente o que mudou:**
   - **Marco / Release:** adicionar nova aba em `TNB-REL-001` (`gdocs mutate create-tab` + `batch --md-file`) e criar **novo** Doc snapshot datado em `04.2 — Snapshots de Estado` (`YYYY-MM-DD — Snapshot docs-status`). Nunca sobrescrever snapshots antigos.
   - **Backlog / Bugs / Versões:** atualizar linhas em `TNB-TRK-001` (`Backlog Funcional`, `Bugs & Dívida Técnica`, `Matriz de Versões`) e conferir o `Dashboard`.
   - **Arquitetura / SQLite / IPC / ADR:** atualizar a aba correspondente de `TNB-ARCH-001` e adicionar nova aba em `TNB-ADR-001` se houver novo ADR.
   - **Áudio:** atualizar `TNB-AUD-001` e `TNB-AUD-002` a partir de `processed/manifest.json` e `QA_REPORT.md`.
   - **Telas:** rodar `node e2e/screens.mjs <pasta>` no Windows, subir os novos PNGs para `03.2 — Capturas & Assets Visuais` e atualizar `Galeria de Telas` em `TNB-UX-001`.
   - **Hub Mestre:** atualizar tabela de estado consolidado e `Última Atualização` em `TNB-HUB-000`.
3. **Verificação obrigatória pós-sync:**
   - `gdocs readonly list-tabs` + `gdocs readonly word-count` nos Docs alterados.
   - `gsheets readonly read` nas abas `Dashboard` e `Resumo QA` garantindo zero erros de fórmula.
   - Confirmar que nenhum segredo, token, `.env`, banco `.db` ou áudio comercial foi enviado ao Drive.

## 4. Especificação de Automação (`/automation`)

Use esta especificação se quiser agendar uma auditoria semanal automática via `/automation`:

- **Nome:** `Auditoria Semanal Tenebrisona Drive vs Repo`
- **Cron sugerido:** `0 9 * * 1` (toda segunda-feira às 09:00 America/Sao_Paulo)
- **Instrução da automação:**
  > Leia a skill `sync-tenebrisona-drive` em `C:\Users\jerin\Tenebrisona\.agents\skills\sync-tenebrisona-drive\SKILL.md`. Compare `docs/status.md`, `package.json`, `git log -n 10` e `electron/services/db/migrations/index.ts` do repositório `C:\Users\jerin\Tenebrisona` com o `00 — Hub Mestre` (`1GZSNNcWDigGEycqg-cqD58TNIcW0UBmBNWUbatEMGW8`) e com a aba `Matriz de Versões` de `TNB-TRK-001` (`1-9pBDg6SR9pDFNzPaxa_gG_HWebCMWDCmSmCqn1ttpQ`). Reporte objetivamente qualquer divergência de versão, commit, migração SQLite, bugs abertos ou testes pendentes — sem sobrescrever documentos sem aprovação, e sugira os comandos exatos de sincronização.
