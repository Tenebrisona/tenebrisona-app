# Segurança

## Como avisar de um problema

Este repositório é privado. Avise o dono do repositório diretamente. Se abrir uma issue, descreva o problema
sem colar segredos, tokens, dados de jogadores nem trechos do banco.

## O que nunca vai para o Git, issues, PRs ou logs de CI

- Arquivos `.env*` (exceto `.env.example`, sem valores reais).
- Tokens e segredos do Spotify: ficam só no processo principal do Electron.
- Bancos locais (`*.db`, `*.sqlite*`, cópias `.bak`): contêm os dados das suas sessões.
- Certificados de assinatura: só nos segredos do GitHub Actions (`CSC_LINK`, `CSC_KEY_PASSWORD`).

## Se um segredo vazar

1. Revogue ou gere outro no serviço de origem. Apagar o arquivo ou o commit não basta.
2. Atualize o `.env` local e os segredos do GitHub.
3. Só depois decida se vale reescrever o histórico.

## O que é verificado automaticamente

O workflow `Security` roda `npm audit` e procura segredos no histórico com o gitleaks. CodeQL e revisão de
dependências não estão ativos: em repositório privado exigem o GitHub Code Security.
