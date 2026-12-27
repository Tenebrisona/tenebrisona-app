# Segurança

[English](SECURITY.md) · **Português (Brasil)**

## Como avisar de uma vulnerabilidade

Use o [relato privado do GitHub](https://github.com/Tenebrisona/tenebrisona-app/security/advisories/new). Não abra issue nem discussão pública.

Diga a versão ou o commit, o sistema, como reproduzir e o que um atacante conseguiria fazer. Não inclua tokens reais, dados de jogadores nem o seu banco. O projeto é mantido por voluntários: respondemos assim que possível e publicamos um aviso quando houver correção.

As correções entram na release mais recente e na `main`.

**Merecem atenção especial:** a ponte com o Foundry VTT e os fones dos jogadores (servidores na rede local), a importação de arquivos e links, o IPC entre a interface e o Electron, e a guarda dos tokens.

## O que nunca vai para o Git, issues, PRs ou logs de CI

- Arquivos `.env*` (exceto `.env.example`, sem valores reais).
- Tokens e segredos: ficam só no processo principal do Electron.
- Bancos locais (`*.db`, `*.sqlite*`, cópias `.bak`): contêm os dados das suas sessões.
- Certificados de assinatura: só nos segredos do GitHub Actions (`CSC_LINK`, `CSC_KEY_PASSWORD`).

## Se um segredo vazar

1. Revogue ou gere outro no serviço de origem. O repositório é público: apagar o arquivo ou o commit não basta.
2. Atualize o `.env` local e os segredos do GitHub.
3. Só depois decida se vale reescrever o histórico.

## O que é verificado automaticamente

O workflow `Security` roda `npm audit` e procura segredos no histórico com o gitleaks. O CodeQL, ligado nas configurações do repositório, procura vulnerabilidades no código. PRs de forks rodam sem acesso aos segredos do repositório.
