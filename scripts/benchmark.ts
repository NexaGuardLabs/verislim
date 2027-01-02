import { getEncoding } from "js-tiktoken";
import { filterCliOutput } from "../src/core/cli-filter.js";
import { createDatabase } from "../src/core/db.js";
import { recallMemory, saveMemory } from "../src/core/memory-engine.js";
import { querySandbox, storeInSandbox } from "../src/core/sandbox-store.js";
import { estimateTokens } from "../src/core/token-meter.js";
import { encodeToon } from "../src/core/toon-encoder.js";

const bpe = getEncoding("o200k_base");

function realTokens(text: string): number {
  if (!text) return 0;
  return bpe.encode(text).length;
}

interface BenchmarkRow {
  workload: string;
  rawReal: number;
  slimReal: number;
  rawEst: number;
  slimEst: number;
}

interface TaskSuccessRow {
  task: string;
  rawReal: number;
  totalSlimReal: number;
  turns: number;
  rereads: number;
  succeeded: boolean;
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
    rawReal: realTokens(raw),
    slimReal: realTokens(filtered.slimOutput),
    rawEst: filtered.rawTokens,
    slimEst: filtered.slimTokens,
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
    rawReal: realTokens(rawJson),
    slimReal: realTokens(toon),
    rawEst: estimateTokens(rawJson),
    slimEst: estimateTokens(toon),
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
    rawReal: realTokens(rawFullHistory),
    slimReal: realTokens(recalled.output),
    rawEst: estimateTokens(rawFullHistory),
    slimEst: recalled.usedTokens,
  };
}

function runTaskSuccessBenchmark(
  task: string,
  errorLineIndex: number,
  needle: string,
): TaskSuccessRow {
  const lines = Array.from({ length: 120 }, (_, idx) =>
    idx + 1 === errorLineIndex
      ? `ERROR: ECONNREFUSED on port 5432 at step ${idx + 1}`
      : `INFO: step ${idx + 1} completed cleanly`,
  );
  const raw = lines.join("\n");
  const rawReal = realTokens(raw);
  const filtered = filterCliOutput("npm test", raw, 30);

  let totalSlimReal = realTokens(filtered.slimOutput);
  let turns = 1;
  let rereads = 0;
  let succeeded = filtered.slimOutput.includes(needle);

  if (!succeeded) {
    // Agent did not see the error on turn 1; simulate an extra sandbox_query re-read turn.
    const db = createDatabase(":memory:");
    const stored = storeInSandbox(
      { source: "npm test", rawText: raw, summaryLines: 8, ttlSeconds: 300 },
      db,
    );
    const queried = querySandbox({ handleId: stored.handleId, keyword: "ERROR", limit: 5 }, db);
    db.close();

    const queryPayload = queried.matches.map((m) => `${m.lineNo}: ${m.content}`).join("\n");
    totalSlimReal += realTokens(queryPayload);
    turns += 1;
    rereads += 1;
    succeeded = queryPayload.includes(needle);
  }

  return { task, rawReal, totalSlimReal, turns, rereads, succeeded };
}

function formatRow(row: BenchmarkRow): string {
  const savedReal = Math.max(0, row.rawReal - row.slimReal);
  const pct = row.rawReal > 0 ? ((savedReal / row.rawReal) * 100).toFixed(1) : "0.0";
  return `| ${row.workload} | ${row.rawReal} | ${row.slimReal} | ${savedReal} (${pct}%) | ${row.rawEst} -> ${row.slimEst} |`;
}

function main(): void {
  const rows = [runCliBenchmark(), runToonBenchmark(), runMemoryBenchmark()];
  const totalRawReal = rows.reduce((acc, r) => acc + r.rawReal, 0);
  const totalSlimReal = rows.reduce((acc, r) => acc + r.slimReal, 0);
  const totalRawEst = rows.reduce((acc, r) => acc + r.rawEst, 0);
  const totalSlimEst = rows.reduce((acc, r) => acc + r.slimEst, 0);
  const totalRow: BenchmarkRow = {
    workload: "**Total**",
    rawReal: totalRawReal,
    slimReal: totalSlimReal,
    rawEst: totalRawEst,
    slimEst: totalSlimEst,
  };

  console.log("### Token Benchmark (`js-tiktoken` `o200k_base` vs heuristic)");
  console.log("");
  console.log("| Workload | Raw BPE | Slim BPE | BPE Saved | Heuristic (Raw -> Slim) |");
  console.log("| --- | ---: | ---: | ---: | ---: |");
  for (const row of rows) {
    console.log(formatRow(row));
  }
  console.log(formatRow(totalRow));

  const taskRows = [
    runTaskSuccessBenchmark("Find tail error (line 118 / 120)", 118, "ECONNREFUSED"),
    runTaskSuccessBenchmark("Find middle error (line 60 / 120)", 60, "ECONNREFUSED"),
  ];

  console.log("");
  console.log("### Task Success & Extra Agent Turns");
  console.log("");
  console.log("| Task | Raw BPE | Total Slim BPE (incl. re-reads) | Turns | Re-reads | Task Success |");
  console.log("| --- | ---: | ---: | ---: | ---: | :---: |");
  for (const t of taskRows) {
    console.log(
      `| ${t.task} | ${t.rawReal} | ${t.totalSlimReal} | ${t.turns} | ${t.rereads} | ${t.succeeded ? "PASS" : "FAIL"} |`,
    );
  }
}

main();
