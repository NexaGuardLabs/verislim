---
name: verislim
description: Cut 40%-75% of AI agent token spend via CLI filtering, TOON encoding, SQLite FTS5 sandboxing, and budgeted memory.
---

# VeriSlim Agent Skill

Follow these rules to minimize context bloat and API token spend:

1. **Wrap noisy shell commands**: Run tests, builds, and linters via `verislim run -- <command>` (or `slim_cli_output` MCP tool) so ANSI noise, progress bars, and `node_modules` frames are stripped.
2. **Sandbox large dumps**: Never paste raw logs, HTML, or large API payloads (>50 lines) into context. Call `sandbox_store`, inspect the 8-line preview, and query slices with `sandbox_query`.
3. **Use TOON for arrays**: Convert uniform JSON arrays with `slim_toon_encode` (`cols: a|b|c`) before reasoning over tabular data.
4. **Budgeted memory**: Store durable facts via `memory_save` and retrieve with `memory_recall` (`format: "toon"`, `maxTokens <= 800`).
5. **Reply concisely**: Report verified results, file paths, and next actions without repeating raw tool dumps.
