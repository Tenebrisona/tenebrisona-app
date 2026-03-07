# Status

Atualize ao encerrar cada bloco de trabalho: o que funciona, o que está quebrado e a próxima tarefa.

**Última atualização:** 2026-12-22, após a reorganização do repositório.

## Módulos

| Módulo | Estado |
|---|---|
| 1.1 Investigações | Parcial: cria, lista e abre. Sem edição, painel de investigadores ou exportação |
| 1.2 Liber Azathoth | Sem rota. Análise de BPM/tom quebrada; corte e volume só no banco |
| 1.3 Soundboard | Sem rota. One-shots e ducking escritos; faltam loops, tags e sequenciador |
| 2.1 Voz | Sem rota. Distorção e eco; `pitchShift` e `bubbleRate` são ignorados |
| 2.2 Sanidade | Stub. Sem sussurros, desafinação real ou recuperação traumática |
| 2.3 Mythos Meter | Stub. Muda volumes, sem drone nem batimentos |
| 2.4 Surtos | Stub. Sorteia, mas não toca nada; a tabela difere da Tabela VII |
| 2.5 Push the Roll | Só o estado, sem botão nem som |

## Problemas conhecidos

- `local-file://` não tem handler no processo principal, então nenhum arquivo local toca (`src/audio/AudioEngine.ts`).
- `session:log` e `session:getLog` não têm handler; a timeline não é salva.
- A sanidade alterada no painel não vai para o banco.
- Voltar ao nível 1 do Mythos silencia o `sfxBus` (`src/audio/MythosScheduler.ts`).
- O filtro de sanidade roda em paralelo ao som limpo (`src/audio/SanityDistortion.ts`).
- O ducking volta a subir logo após a queda (`src/audio/DuckingController.ts`).
- `asset.repo.ts` e `investigation.repo.ts` montam colunas SQL com chaves vindas do renderer.
- `downloader.service.ts` passa a URL ao `yt-dlp` sem validar.
- `audio-analyzer.service.ts` chama um script que não existe e usa `__dirname` em um módulo ESM.
- O microfone continua aberto ao entrar no modo Ao Vivo.

## Próxima tarefa

Passo 1 do [roadmap](product/vision-and-roadmap.md): primeiro som de ponta a ponta.
