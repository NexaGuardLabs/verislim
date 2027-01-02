# Changelog

All notable changes to **VeriSlim** will be documented in this file.

## [1.1.0] - 2027-01-02

### Added
- **Middle Error Retention & Sandbox Handle**: `filterCliOutput` preserves middle `error`/`fail`/`warn` lines with context within `maxLines`/`maxChars` and reports `omittedMatches`; `verislim run` saves full untrimmed output to the SQLite sandbox (respecting `REDACT_PII=true`) and prints a retrievable handle (`verislim sandbox <handleId> [keyword|--lines a-b]`).
- **CLI Resilience**: Added `--raw` flag, verbose flag detection (`-v`, `--verbose`, `--debug`), non-hanging pass-through for watch/follow commands, `ENOBUFS` buffer-limit handling, and raw fallback with preserved exit codes if filtering fails.
- **Real Tokenizer & Task-Success Benchmark**: `scripts/benchmark.ts` now uses `js-tiktoken` (`o200k_base`) alongside the fast heuristic and measures task success + extra `sandbox_query` re-read turns.
- **Verification**: Added injectable `src/core/env.ts` (`Clock`, `PiiRedactor`), seeded `fast-check` model tests, and `verify = tsc --noEmit && vitest run && npm run build && node dist/cli.js --help` (Blood-inspired verification workflow).

### Fixed
- **Lossless TOON Table Encoding**: `encodeToon` now keeps `"true"`/true, `"false"`/false, `"1"`/1, and `"null"`/null distinct, with `decodeToonTable` round-trip tests.

## [1.0.2] - 2027-01-02

### Fixed
- **`verislim run` Cross-Platform Execution**: Multi-argument commands on POSIX now bypass the shell via `spawnSync(file, args)` so scripts with spaces and brackets do not trigger `/bin/sh` syntax errors; Windows preserves `shell: true` with per-argument quoting (`quoteWinArg`) so `.cmd` shims like `npm` and quoted arguments both work; reports `proc.error` when spawning fails.
- **Release Scripts**: `scripts/deploy-github.ps1` and `scripts/deploy-github.sh` now read the version from `package.json` instead of hard-coding `v1.0.0`.

### Added
- **Offline Ollama Streaming Benchmark**: Added `scripts/benchmark-ollama.ts` benchmarking NDJSON delta reconstruction and TOON savings (PR #7, thanks `@Ankitkumar1141`).
- **Cross-Platform CI & Tests**: Expanded CI matrix to `ubuntu-latest`, `windows-latest`, and `macos-latest` × Node `22`/`24` with `fail-fast: false`, and added `tests/cli-usage.test.ts`.
- **Documentation**: Added README `Limits` note and documented security defaults in `SECURITY.md`.

## [1.0.1] - 2027-01-01

### Security & Breaking Changes
- **Loopback-First Binding**: The REST server now binds to `127.0.0.1` by default (`HOST` env var) and refuses to bind to any non-loopback host without `VERISLIM_API_KEY` configured.
- **Docker Requires API Key**: `Dockerfile` now sets `HOST=0.0.0.0` internally, and `docker-compose.yml` publishes `127.0.0.1:3460:3460` and requires `VERISLIM_API_KEY` to be set.
- **Opt-In CORS & Constant-Time Auth**: Cross-origin browser access is disabled unless `CORS_ORIGIN` is set; Bearer tokens are compared in constant time via SHA-256 + `timingSafeEqual`.

### Added
- **`verislim stats --json`**: Added JSON output flag for programmatic savings reporting (PR #4).

### Changed
- **Dependencies & Runtime**: Bumped `engines.node` to `>=22.12.0` (CI `[22, 24]`), upgraded `zod` to `^4.6.7`, and upgraded `vitest` to `^5.1.2`.

## [1.0.0] - 2026-12-31

### Added
- **CLI Filter Engine (`src/core/cli-filter.ts`)**: Strips ANSI escape sequences, carriage-return progress bars, consecutive duplicate lines (`[xN repeated]`), `node_modules` stack frames, and truncates middle sections while preserving head and tail error lines.
- **TOON Encoder (`src/core/toon-encoder.ts`)**: Lossless tabular encoder (`cols: a|b|c`) for uniform JSON object arrays and compact nested object serialization.
- **Context Sandbox (`src/core/sandbox-store.ts`)**: SQLite FTS5 blob store returning compact handle + preview with keyword-based slice querying.
- **Contract-Verified Memory Engine (`src/core/memory-engine.ts`)**: SQLite WAL + FTS5 memory with SHA-256 deduplication, TTL expiry, optional PII redaction, strict `userId` isolation, strict `maxTokens` budget enforcement, and session checkpoints.
- **Token Meter & Savings Ledger (`src/core/token-meter.ts`)**: Zero-dependency token estimator and SQLite `savings_log` reporting USD saved across Claude, OpenAI, and Gemini tiers.
- **REST API (`src/api/server.ts`)**: Express server with Helmet, CORS, Zod validation, and optional Bearer `VERISLIM_API_KEY`.
- **MCP Server (`src/mcp/mcp-server.ts`)**: Stdio MCP server exposing 7 token-saving tools.
- **CLI (`src/cli.ts`)**: `serve`, `mcp`, `run -- <command>`, and `stats` subcommands with Node `>= 20.0.0` startup guard.
- **Verification & Benchmark**: Unit tests, `fast-check` property tests (100 runs each), and deterministic benchmark suite.
