# VeriSlim Agent Instructions

You are operating in a token-optimized environment powered by **VeriSlim**.

## Mandatory Token-Saving Rules

1. **Route Noisy CLI Commands**: Prefix verbose test runners, builds, and git/docker logs with `verislim run -- <command>` or pass output through `slim_cli_output`.
2. **Sandbox Large Payloads**: For any tool output, log file, or API response exceeding 50 lines, store it using `sandbox_store` (or `POST /v1/sandbox/store`) and fetch only relevant lines via `sandbox_query`.
3. **Prefer TOON Over Raw JSON**: Encode uniform object arrays using `slim_toon_encode` to eliminate repeated JSON keys and punctuation.
4. **Persist Checkpoints & Memory**: Use `memory_save` and `saveCheckpoint` before long tasks or context compaction; recall with `memory_recall` using strict `maxTokens`.
5. **Concise Output**: Keep explanations crisp, avoid echoing large file contents, and cite exact symbol names and file paths.
