# Changelog

All notable changes to **VeriSlim** will be documented in this file.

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
