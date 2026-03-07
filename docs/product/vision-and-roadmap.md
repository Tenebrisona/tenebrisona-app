# Visão e roadmap

O Tenebrisona é um app desktop de sonoplastia para sessões de *Call of Cthulhu*. O Guardião narra; o app cuida de volumes, tensão e reação sonora à sanidade da mesa.

## Princípios

- **Zero distração ao vivo.** O modo Ao Vivo mostra só o que se usa durante a cena.
- **O som segue o estado do jogo.** Sanidade, Mythos Meter e surtos mudam o áudio sem ajuste manual.
- **Os arquivos originais nunca são alterados.** Corte, volume, BPM e tom são metadados.

## Roadmap

1. **Primeiro som de ponta a ponta.** Importar, salvar, tocar no Soundboard e ter ducking correto. Exige um protocolo local restrito aos assets cadastrados e validação no IPC.
2. **FSM testada.** Sanidade em pontos, limiares, perda de 5+ com INT, perda diária de um quinto e a Tabela VII. Só ela comanda os barramentos.
3. **Sessão jogável.** Painel de investigadores, sanidade e timeline salvas, rota para a sessão com Preparo e Ao Vivo.
4. **Spotify como fonte de música.** Conforme o [ADR 0003](../adr/0003-spotify-and-local-audio.md).
5. **Liber Azathoth completo.** Corte visual, BPM e tom, download.
6. **Horror cósmico.** Camadas do Mythos Meter, sons dos surtos, cicatriz sonora, Push the Roll e modulador de voz.

## Depois do MVP

Integração com VTT, exportação da timeline, sincronização de playlists, geradores de ambiente e alucinações focadas por jogador.
