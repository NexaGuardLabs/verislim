import { filterCliOutput } from "../src/core/cli-filter.js";
import { createDatabase } from "../src/core/db.js";
import { recallMemory, saveMemory } from "../src/core/memory-engine.js";
import { estimateTokens } from "../src/core/token-meter.js";
import { encodeToon } from "../src/core/toon-encoder.js";

interface BenchmarkRow {
  workload: string;
  rawTokens: number;
  slimTokens: number;
}

function runCliBenchmark(): BenchmarkRow {
  const lines: string[] = [];
  for (let i = 1; i <= 80; i += 1) {
    if (i <= 3) {
      lines.push(`\u001b[36m[build]\u001b[0m compiling module ${i}...`);
    } else if (i <= 35) {
      lines.push(`\u001b[33mwarn\u001b[0m: peer dependency mismatch in workspace package`);
    } else if (i <= 65) {
      lines.push(`    at Runner.exec (node_modules/vitest/dist/vendor/tinypool_${i}.js:42:11)`);
    } else if (i <= 75) {
      lines.push(`progress 10%\rprogress 50%\rprogress 100% step=${i}`);
    } else {
      lines.push(`\u001b[31mFAIL\u001b[0m src/auth.test.ts > expected 200, received 401 (line ${i})`);
    }
  }
  const raw = lines.join("\n");
  const filtered = filterCliOutput("npm test", raw, 30);
  return {
    workload: "80-Line Noisy ANSI Test Log",
    rawTokens: filtered.rawTokens,
    slimTokens: filtered.slimTokens,
  };
}

function runToonBenchmark(): BenchmarkRow {
  const payload = Array.from({ length: 50 }, (_, i) => ({
    id: 1000 + i,
    service: `svc-worker-${(i % 5) + 1}`,
    region: i % 2 === 0 ? "us-east-1" : "eu-west-1",
    status: i % 7 === 0 ? "degraded" : "healthy",
    latencyMs: 12 + (i % 40),
    version: "1.4.2",
  }));

  const rawJson = JSON.stringify(payload, null, 2);
  const toon = encodeToon(payload);

  return {
    workload: "50-Row Uniform JSON API Payload",
    rawTokens: estimateTokens(rawJson),
    slimTokens: estimateTokens(toon),
  };
}

function runMemoryBenchmark(): BenchmarkRow {
  const db = createDatabase(":memory:");
  const allTexts: string[] = [];

  for (let i = 1; i <= 30; i += 1) {
    const text = `Decision #${i}: service-${i} uses SQLite WAL with retry budget ${i * 10}ms and circuit breaker threshold 5.`;
    allTexts.push(text);
    saveMemory(
      {
        userId: "bench_user",
        content: text,
        tags: ["arch", `s${i % 3}`],
        importance: (i % 5) + 1,
      },
      db,
    );
  }

  const rawFullHistory = JSON.stringify(allTexts);
  const recalled = recallMemory(
    {
      userId: "bench_user",
      query: "",
      maxTokens: 250,
      format: "toon",
    },
    db,
  );
  db.close();

  return {
    workload: "30-Item Memory Recall (250-Token Cap)",
    rawTokens: estimateTokens(rawFullHistory),
    slimTokens: recalled.usedTokens,
  };
}

function formatRow(row: BenchmarkRow): string {
  const saved = Math.max(0, row.rawTokens - row.slimTokens);
  const pct = row.rawTokens > 0 ? ((saved / row.rawTokens) * 100).toFixed(1) : "0.0";
  return `| ${row.workload} | ${row.rawTokens} | ${row.slimTokens} | ${saved} | ${pct}% |`;
}

function main(): void {
  const rows = [runCliBenchmark(), runToonBenchmark(), runMemoryBenchmark()];
  const totalRaw = rows.reduce((acc, r) => acc + r.rawTokens, 0);
  const totalSlim = rows.reduce((acc, r) => acc + r.slimTokens, 0);
  const totalRow: BenchmarkRow = {
    workload: "**Total**",
    rawTokens: totalRaw,
    slimTokens: totalSlim,
  };

  console.log("| Workload | Raw Tokens | Slim Tokens | Tokens Saved | Reduction |");
  console.log("| --- | ---: | ---: | ---: | ---: |");
  for (const row of rows) {
    console.log(formatRow(row));
  }
  console.log(formatRow(totalRow));
}

main();
