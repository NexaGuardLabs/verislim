# VeriSlim v1.0.0 Release Notes

**VeriSlim** is an open-source, MIT-licensed AI Token-Saving Proxy, Context Sandbox, TOON Encoder, and Contract-Verified Memory Engine built by **Yogesh Pardhi (NexaGuard Labs)**.

## Highlights
- **5 Core Token-Saving Engines**: CLI Output Filter, TOON Encoder, SQLite FTS5 Context Sandbox, Budgeted Memory Engine, and Token Savings Meter.
- **Universal Integration**: Works with Antigravity, Claude Code, Cursor, Codex, OpenAI, Gemini, Ollama, and WhatsApp bots via **CLI**, **REST API** (`PORT=3460`), and **stdio MCP Server** (7 tools).
- **Zero-Cost Self-Hosting**: Single-file SQLite WAL + FTS5 storage with Docker, Docker Compose, and PM2 configs included.
- **Property-Tested Guarantees**: Verified with `fast-check` for monotonic CLI compression, strict `maxTokens` recall budgets, and strict `userId` memory isolation.
