# Pactora — environment audit

## Before implementation

- Windows workspace: `C:\Users\David\OneDrive\Desktop`. `git status --short` reported that it was not a Git repository. No `Pactora` directory, inherited `AGENTS.md` or Pactora files found in the workspace or immediate user/Downloads/Documents directories; the attached blueprint was in Downloads. Other named projects are unrelated and unchanged.
- Blueprint copied unchanged to `docs/PRODUCT_BLUEPRINT.md`. Windows `Get-FileHash` matched source and destination: SHA-256 `85D7F1CF95B8232F1FAE03798D5071B7B86E0D22CD37AFCD22DF30EA4BDACA65`.
- Windows: Node `24.20.0`, npm `11.19.0` (`npm.cmd`), Git `2.55.0.windows.5`. `Get-Command` found no Go, Gno CLIs, pnpm, TypeScript, Docker, `psql` or `pg_ctl`. No Pactora database/chain environment settings were found (names only inspected).
- Ubuntu 24.04.5 LTS on WSL 2: Git, make, C compiler, curl, Python 3. No Go/Gno or PostgreSQL binaries initially available; Ubuntu offered PostgreSQL 16.15 (security-maintained distribution package). Use WSL for Gno and local PostgreSQL; leave Windows `PATH` unchanged.
- Verified against official [Gno installation](https://docs.gno.land/builders/install/), [security](https://docs.gno.land/resources/gno-security-guide/), [review checklist](https://docs.gno.land/resources/gno-ai-contract-review/), [testing](https://docs.gno.land/resources/gno-testing/) and [network](https://docs.gno.land/resources/gnoland-networks/) docs. Context7 did not have a matching Gno library; Gno details are taken from official docs and release source instead.
- Read-only Onyx `/status` answered `onyx-1`, build `v1.8.1-rc.1`, not catching up, and `tx_index: off`. `/graphql` is the playground; actual `/graphql/query` answered `__typename` with `Query`. Use the RPC block/result interface and do not infer a successful transaction from either endpoint probe.

## Installation strategy

- Official Gno prebuilt installer for `v1.8.1` ran under WSL but GitHub's anonymous release API returned `403` (rate limit). The fallback used upstream source at `296f29ac3a70e2110bdc84c0975aa43625b31132`; the upstream tag was verified with `git rev-parse HEAD`. This is also the commit of the Onyx `v1.8.1-rc.1` build. The source archive does not include Git metadata, so upstream Makefile build strings print `.+` for `gno version` and `HEAD.+` for `gnokey version`. `gnodev local --help` confirmed the installed binary; compilation and local transactions confirm functionality, not just file presence.
- Go from official `go.dev/dl` archive, pinned and SHA-256 checked, to build Gno in WSL. Ubuntu's default Go candidate was 1.22; insufficient for the pinned Gno source (`go 1.25.9`).
- PostgreSQL 16 from Ubuntu's supported repositories per [PostgreSQL Ubuntu installation docs](https://www.postgresql.org/download/linux/ubuntu/); no Docker or extra database server required. TypeScript and other packages are project-local and locked by npm.

## Installed and exercised

| Item | Checked version | Verification |
| --- | --- | --- |
| Go | `1.26.11 linux/amd64` | `go version` after archive SHA-256 check; used to build Gno |
| `gno`, `gnokey`, `gnodev` | `v1.8.1` source commit above | `make install.gno install.gnokey install.gnodev`, `gno fmt -diff ./...`, `gno lint ./...`, `gno test -v ./...`, `gnodev` and `gnokey maketx call` through test harness |
| PostgreSQL | `16.15` Ubuntu `16.15-0ubuntu0.24.04.1` | `apt-get install -y --no-install-recommends postgresql-16`, `psql --version`, `pg_lsclusters`, `pg_isready`, migrations in a disposable test schema |
| Runtime and package manager | Node `24.20.0`, npm `11.19.0` | `node --version`, `npm.cmd --version` |
| Application dependencies | Fastify `5.12.8`, rate-limit `11.3.0`, Better Auth `1.7.29`, Zod `4.6.7`, Drizzle `0.45.4`, pg `8.23.1`, Nodemailer `10.6.3`, S3 client `3.1185.0` | exact npm installs and lockfile, `npm audit --omit=dev` |
| TypeScript dev tooling | TypeScript `7.0.2`, Node types `24.19.4`, pg types `8.23.1`, Nodemailer types `8.0.2` | `npm run typecheck`, `npm run build` |

First Gno lint/test on an empty shared module cache hit `modcache already locked` when invoked concurrently; serial commands passed after the package was resolved. One Windows E2E invocation hit `ECONNREFUSED` after an idle WSL stop; leaving a WSL console or process open keeps PostgreSQL/listener forwarding available. Test credentials stayed in untracked private temp storage outside OneDrive. There was no reason to install pnpm, Docker or a Windows PostgreSQL service.
