# Security / Segurança

**English** · [Português](#português)

## Report a vulnerability

Use [GitHub Private Vulnerability Reporting](https://github.com/Tenebrisona/tenebrisona-app/security/advisories/new). Do not open an issue or a public discussion.

Tell us the version or commit, the system, how to reproduce it and what an attacker could do. Do not include real tokens, players' data or your database. The project is kept by volunteers: we answer as soon as we can and publish an advisory when there is a fix.

Fixes go to the latest release and to `main`.

**Especially relevant:** the Foundry VTT bridge and the players' headphones (servers on the local network), importing files and links, IPC between the interface and Electron, and storage of tokens.

## Português

### Como avisar de uma vulnerabilidade

Use o [relato privado do GitHub](https://github.com/Tenebrisona/tenebrisona-app/security/advisories/new). Não abra issue nem discussão pública.

Diga a versão ou o commit, o sistema, como reproduzir e o que um atacante conseguiria fazer. Não inclua tokens reais, dados de jogadores nem o seu banco. O projeto é mantido por voluntários: respondemos assim que possível e publicamos um aviso quando houver correção.

As correções entram na release mais recente e na `main`.

### O que nunca vai para o Git, issues, PRs ou logs de CI

- Arquivos `.env*` (exceto `.env.example`, sem valores reais).
- Tokens e segredos: ficam só no processo principal do Electron.
- Bancos locais (`*.db`, `*.sqlite*`, cópias `.bak`): contêm os dados das suas sessões.
- Certificados de assinatura: só nos segredos do GitHub Actions (`CSC_LINK`, `CSC_KEY_PASSWORD`).

### Se um segredo vazar

1. Revogue ou gere outro no serviço de origem. O repositório é público: apagar o arquivo ou o commit não basta.
2. Atualize o `.env` local e os segredos do GitHub.
3. Só depois decida se vale reescrever o histórico.

### O que é verificado automaticamente

O workflow `Security` roda `npm audit` e procura segredos no histórico com o gitleaks. PRs de forks rodam sem acesso aos segredos do repositório.
