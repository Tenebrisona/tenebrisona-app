# 0003. Spotify e áudio local se alternam, sem se sobrepor

[English](0003-spotify-and-local-audio.md) · **Português (Brasil)**

**Status:** aceito, ainda não implementado

## Contexto

O backlog previa o Spotify tocando sob efeitos locais, com ducking pelo volume. Três fatos mudam isso (dezembro de 2026):

- A [política do Spotify](https://developer.spotify.com/policy) proíbe sobrepor ou misturar o conteúdo dele com outro áudio.
- O Web Playback SDK depende de Widevine, que o Electron padrão não inclui. Seria preciso o [build da castLabs](https://github.com/castlabs/electron-releases) com assinatura de produção.
- O áudio do Spotify não chega à Web Audio API, então os efeitos de sanidade nunca se aplicariam a ele.

## Decisão

- **Reprodução pelo Spotify Connect.** O app controla o Spotify já aberto no computador pela [Web API](https://developer.spotify.com/documentation/web-api/reference/start-a-users-playback). Não usa o Web Playback SDK nem Widevine.
- **Uma fonte por vez.** Antes de qualquer som local, o app pausa o Spotify. Quando o áudio local termina, ele retoma. A transição é uma troca, não um ducking.
- **Cenas com sanidade, Mythos Meter ou surtos usam áudio local.** O Spotify serve para música de investigação, viagem e intervalos.
- **Login com PKCE** e retorno em `http://127.0.0.1`, porque [`localhost` não é aceito](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri). Sem client secret.
- **Tokens ficam no processo principal**, cifrados com `safeStorage`. O renderer recebe só o estado do player.

## Consequências

- Exige Spotify Premium e o app do Spotify aberto. No [modo de desenvolvimento](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security), o limite é de 5 usuários por Client ID.
- Os efeitos sonoros interrompem a música do Spotify. Para tocar os dois juntos, a faixa precisa ser um arquivo local.
- O código do desenho antigo, que entregava o token à interface, foi removido. A integração começa do zero, com login e tokens só em `electron/` e um cliente em `src/spotify/`.
