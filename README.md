<p align="center">
  <img src="assets/social-preview.svg" alt="VeriSlim Banner" width="100%" />
</p>

# VeriSlim (`verislim`)

**VeriSlim** is a 100% free, MIT-licensed open-source **AI Token-Saving Proxy, Context Sandbox, TOON Encoder, and Contract-Verified Memory Engine** for Antigravity, Claude Code, Cursor, Codex, OpenAI, Gemini, Ollama, and WhatsApp bots.

Cut **40%–75%** of AI agent token spend (and up to **98%** on noisy logs and large tool dumps) with a single-file SQLite WAL + FTS5 engine.

---

## Reproducible Benchmark

Generated via `npm run benchmark`:

| Workload | Raw Tokens | Slim Tokens | Tokens Saved | Reduction |
| --- | ---: | ---: | ---: | ---: |
| 80-Line Noisy ANSI Test Log | 1338 | 187 | 1151 | 86.0% |
| 50-Row Uniform JSON API Payload | 2158 | 615 | 1543 | 71.5% |
| 30-Item Memory Recall (250-Token Cap) | 762 | 229 | 533 | 69.9% |
| **Total** | **4258** | **1031** | **3227** | **75.8%** |

---

## Core Engines

1. **CLI Output Filter (`src/core/cli-filter.ts`)** — Strips ANSI escape codes, carriage-return progress bars, consecutive duplicate lines (`[xN repeated]`), `node_modules` stack frames, and truncates middle sections while preserving head and tail error lines.
2. **TOON Encoder (`src/core/toon-encoder.ts`)** — Lossless encoder that converts arrays of uniform JSON objects into compact header+pipe tabular rows (`cols: a|b|c\n1|2|3`) and strips redundant JSON quotes/whitespace.
3. **Context Sandbox (`src/core/sandbox-store.ts`)** — Stores large raw logs, API JSON, or HTML in SQLite FTS5 (`sandbox_blobs`) and returns only `{ handleId, lineCount, preview, savedTokens }`. Agents fetch matching slices with `querySandbox`.
4. **Contract-Verified Memory Engine (`src/core/memory-engine.ts`)** — SQLite WAL + FTS5 memory with SHA-256 deduplication, TTL expiry, optional PII redaction (`REDACT_PII=true`), strict `userId` isolation, strict `maxTokens` budget enforcement, and session checkpoints (`saveCheckpoint`).
5. **Token Meter & Savings Ledger (`src/core/token-meter.ts`)** — Zero-dependency token estimator and SQLite `savings_log` reporting total tokens saved and estimated USD saved across Claude Sonnet 4, Claude Opus 4, GPT-4o, and Gemini 2.5 Pro.

---

## Limits

- The runtime token meter (`estimateTokens`) is a fast heuristic (~4 chars/token + punctuation adjustment); `npm run benchmark` uses `js-tiktoken` (`o200k_base`) for BPE token measurements.
- USD savings estimates use static per-million-token rates; verify current rates on each provider's pricing page.
- Watch/follow commands (`watch`, `--watch`, `tail -f`, `docker logs -f`) stream raw output directly so they never hang.
- Verification uses a **Blood-inspired** workflow (seeded `fast-check` model tests, injectable `env.ts`, Stryker baseline) — not verified with the Blood compiler.

---

## Prerequisites

- **Node.js `>= 22.12.0`** (enforced at startup in `src/cli.ts`)
- **npm** (or Docker / PM2 for containerized or daemonized hosting)

---

## Quick Start (Zero-Clone `npx`)

Run VeriSlim instantly without cloning:

```bash
# Start the stdio MCP server (7 tools)
npx -y verislim mcp

# Start the REST API server (default PORT=3460)
npx -y verislim serve

# Run any noisy shell command through VeriSlim's CLI filter
npx -y verislim run -- npm test

# View cumulative token and USD savings
npx -y verislim stats
npx -y verislim stats --json
```

### 1-Click MCP Configuration

**Antigravity / Claude Desktop / Cursor (`mcp_config.json` / `claude_desktop_config.json` / `.cursor/mcp.json`):**

```json
{
  "mcpServers": {
    "verislim": {
      "command": "npx",
      "args": ["-y", "verislim", "mcp"]
    }
  }
}
```

**VS Code (`.vscode/mcp.json`):**

```json
{
  "servers": {
    "verislim": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "verislim", "mcp"]
    }
  }
}
```

### From Source

```bash
git clone https://github.com/NexaGuardLabs/verislim.git
cd verislim
npm install
npm run verify
npm run build
```

### REST API Endpoints (`PORT=3460`)

Set `VERISLIM_API_KEY` in `.env` to require `Authorization: Bearer <token>` on all `/v1/*` routes.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Health check & Node version |
| `POST` | `/v1/cli/compress` | Filter noisy CLI output |
| `POST` | `/v1/toon/encode` | Encode JSON data to TOON |
| `POST` | `/v1/sandbox/store` | Store large blob in FTS5 sandbox |
| `POST` | `/v1/sandbox/query` | Query sandbox blob by keyword |
| `POST` | `/v1/memory/save` | Save deduplicated, TTL-aware memory |
| `POST` | `/v1/memory/recall` | Recall memories under `maxTokens` |
| `POST` | `/v1/checkpoint/save` | Save session checkpoint |
| `GET` | `/v1/savings/report` | Token & USD savings report |

### MCP Server Configuration

Add VeriSlim to your MCP client (or use the `npx` config above):

```json
{
  "mcpServers": {
    "verislim": {
      "command": "node",
      "args": ["/absolute/path/to/verislim/dist/cli.js", "mcp"]
    }
  }
}
```

Exposed MCP tools: `slim_cli_output`, `slim_toon_encode`, `sandbox_store`, `sandbox_query`, `memory_save`, `memory_recall`, `savings_report`.

---

## Self-Hosting (Docker & PM2)

### Docker Compose
```bash
docker compose up -d --build
```

### PM2
```bash
npm run build
pm2 start ecosystem.config.cjs
```

---

## Deploying to GitHub

Use the included release scripts to verify, build, commit, tag `v1.1.0`, push `main`, and publish the GitHub Release:

```powershell
# Windows PowerShell
.\scripts\deploy-github.ps1 -RepoUrl "https://github.com/NexaGuardLabs/verislim.git"
```

```bash
# Linux / macOS
./scripts/deploy-github.sh "https://github.com/NexaGuardLabs/verislim.git"
```

---

## About Us

**VeriSlim** is created and maintained by **Yogesh Pardhi** at **NexaGuard Labs** (`yogeshpardhi13@gmail.com`). Our mission is to make AI agent workflows fast, verifiable, and affordable through deterministic context engineering.

---

## License

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Yogesh Pardhi / NexaGuard Labs.

---

## Part of the NexaGuard Labs AI Suite

- **[VeriSlim](https://github.com/NexaGuardLabs/verislim)** — Cut 40%–75% of AI agent token spend (CLI filter, SQLite sandbox, TOON encoder, MCP + REST).
- **[VeriMem](https://github.com/NexaGuardLabs/verimem)** — \$0/mo single-file SQLite universal AI memory layer (MCP + REST + WhatsApp ready).
- **[VeriSkills](https://github.com/NexaGuardLabs/VeriSkills)** — 10 hard-gated `SKILL.md` engineering, debugging, UI-audit, and token-saving skills.
