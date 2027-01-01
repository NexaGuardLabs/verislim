// Run offline with npx tsx scripts/benchmark-ollama.ts
import assert from "node:assert/strict";
import { estimateTokens } from "../src/core/token-meter.js";
import { encodeToon } from "../src/core/toon-encoder.js";

const answer = "Build succeeded.\nAll 42 tests passed.";
const metadata = { model: "llama3.2", created_at: "2025-01-01T00:00:00Z" };
const chunks = Array.from(answer, (response) => ({ ...metadata, response, done: false }));
const terminal = {
  ...metadata,
  response: "",
  done: true,
  done_reason: "stop",
  eval_count: chunks.length,
  total_duration: 500_000_000,
};

// Preserve every delta and the final metrics. Encode the uniform rows separately
// so the terminal event's extra fields don't disable tabular compression.
const raw = [...chunks, terminal].map((chunk) => JSON.stringify(chunk)).join("\n");
const events = raw.split("\n").map((line) => JSON.parse(line));
const last = events.pop();
assert.equal(last.done, true);
assert.equal(events.map((event) => event.response).join(""), answer);
const slim = encodeToon({ chunks: events, terminal: last });
const rawTokens = estimateTokens(raw);
const slimTokens = estimateTokens(slim);
assert.ok(slimTokens < rawTokens);
console.table([{ workload: "Ollama NDJSON", rawTokens, slimTokens, savedTokens: rawTokens - slimTokens }]);
