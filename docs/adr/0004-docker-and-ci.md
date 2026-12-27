# 0004. Docker only for tests and packages, not to publish the app

**English** · [Português (Brasil)](0004-docker-and-ci.pt-BR.md)

**Status:** accepted. The E2E suite on Linux does not fully pass yet

## Context

Tenebrisona is a desktop app: there is no server to deploy. Even so, there was no repeatable way to test on Linux and to build packages without depending on one machine. The repository was private, so every GitHub Actions minute counted, and Windows spends more of them.

## Decision

- **Docker for checks, E2E on Linux and packages.** No container serves the interface or publishes a port. Development stays on Windows.
- **The code is copied into the image, not mounted.** That way, `node_modules` and builds from Linux never replace the ones from Windows.
- **electron-builder image from `ghcr.io`,** with a fixed tag and digest. The Docker Hub one is not used. The suffix `27.0.0-alpha.2` belongs to the image; the electron-builder in use is version 26, from the lockfile.
- **In the container, the Chromium sandbox is off** through `ELECTRON_DISABLE_SANDBOX`, because turning it on would require more privileges. The isolation is that of the container itself, without `privileged` and with a regular user. On GitHub Actions, the sandbox stays on.
- **Only versions of Actions that run on Node 24.**
- **The official installer comes from Windows on GitHub Actions.** The one made with Wine is for checking.
- **No CodeQL or dependency review:** in a private repository they require GitHub Code Security. `npm audit` and gitleaks stay.

**Update of December 26, 2026:** the repository is now public (`Tenebrisona/tenebrisona-app`). Minutes of the standard Actions runners no longer count, and CodeQL and dependency review are available at no cost. Turning them on is a separate decision.

**Update of December 27, 2026:** CodeQL is on, with the default setup of GitHub. Dependency review is still off.

## Consequences

- E2E on Linux should not be a required check until it proves stable.
- Fixed versions do not update themselves: Node, the electron-builder image and gitleaks need manual review.
- Wine and Linux do not replace manual testing on Windows, above all of sound, microphone and installation.
