---
paths:
  - "src/spotify/**"
  - "electron/services/spotify*"
  - "electron/main/ipc/spotify*"
---

# Spotify

Leia `docs/adr/0003-spotify-and-local-audio.pt-BR.md` antes de mudar algo aqui.

- Spotify e áudio local se alternam. Pause o Spotify antes de tocar qualquer som local.
- Controle a reprodução pela Web API (Spotify Connect). Não adicione o Web Playback SDK.
- Login com PKCE e retorno em `http://127.0.0.1`. Sem client secret e sem `localhost`.
- Tokens ficam no processo principal, com `safeStorage`. O renderer recebe só o estado do player.
- Trate 401 (renovar token), 403 (sem Premium), 404 (nenhum dispositivo ativo) e 429 (`Retry-After`).
- A API muda com frequência. Confira a documentação oficial antes de usar um endpoint.
