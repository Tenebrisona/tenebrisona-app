# Security

**English** · [Português (Brasil)](SECURITY.pt-BR.md)

## Report a vulnerability

Use [GitHub Private Vulnerability Reporting](https://github.com/Tenebrisona/tenebrisona-app/security/advisories/new). Do not open an issue or a public discussion.

Tell us the version or commit, the system, how to reproduce it and what an attacker could do. Do not include real tokens, players' data or your database. The project is kept by volunteers: we answer as soon as we can and publish an advisory when there is a fix.

Fixes go to the latest release and to `main`.

**Especially relevant:** the Foundry VTT bridge and the players' headphones (servers on the local network), importing files and links, IPC between the interface and Electron, and storage of tokens.

## What never goes to Git, issues, PRs or CI logs

- `.env*` files (except `.env.example`, without real values).
- Tokens and secrets: they stay only in Electron's main process.
- Local databases (`*.db`, `*.sqlite*`, `.bak` copies): they hold the data of your sessions.
- Signing certificates: only in the GitHub Actions secrets (`CSC_LINK`, `CSC_KEY_PASSWORD`).

## If a secret leaks

1. Revoke it, or make a new one, in the service it came from. The repository is public: deleting the file or the commit is not enough.
2. Update the local `.env` and the GitHub secrets.
3. Only then decide whether rewriting the history is worth it.

## What is checked automatically

The `Security` workflow runs `npm audit` and looks for secrets in the history with gitleaks. CodeQL, turned on in the settings of the repository, looks for vulnerabilities in the code. PRs from forks run without access to the secrets of the repository.
