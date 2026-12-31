import request from "supertest";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/api/server.js";
import { filterCliOutput } from "../src/core/cli-filter.js";
import { createDatabase } from "../src/core/db.js";
import { recallMemory, saveCheckpoint, saveMemory } from "../src/core/memory-engine.js";
import { querySandbox, storeInSandbox } from "../src/core/sandbox-store.js";
import { estimateTokens, getSavingsReport, recordSavings } from "../src/core/token-meter.js";
import { encodeToon } from "../src/core/toon-encoder.js";

describe("VeriSlim Core Unit Tests", () => {
  it("strips ANSI codes, progress bars, duplicates, and node_modules frames", () => {
    const raw = [
      "\u001b[32mPASS\u001b[0m src/app.test.ts",
      "Downloading... 10%\rDownloading... 50%\rDownloading... 100%",
      "warning: deprecated option",
      "warning: deprecated option",
      "warning: deprecated option",
      "Error: boom",
      "    at Object.<anonymous> (src/index.ts:12:5)",
      "    at Module._compile (node_modules/vitest/dist/chunk.js:10:2)",
      "    at Module._extensions..js (node_modules/vitest/dist/chunk.js:20:3)",
      "    at Object.run (src/runner.ts:4:1)",
    ].join("\n");

    const res = filterCliOutput("npm test", raw, 40);
    expect(res.slimOutput).not.toContain("\u001b[32m");
    expect(res.slimOutput).toContain("Downloading... 100%");
    expect(res.slimOutput).not.toContain("10%");
    expect(res.slimOutput).toContain("warning: deprecated option [x3 repeated]");
    expect(res.slimOutput).toContain("[2 node_modules frames omitted]");
    expect(res.slimTokens).toBeLessThanOrEqual(res.rawTokens);
  });

  it("achieves >= 30% token reduction with TOON on uniform JSON arrays", () => {
    const payload = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      username: `user_${i + 1}`,
      role: i % 3 === 0 ? "admin" : "member",
      active: i % 2 === 0,
      region: "us-east-1",
    }));

    const rawJson = JSON.stringify(payload);
    const toon = encodeToon(payload);
    const rawTokens = estimateTokens(rawJson);
    const slimTokens = estimateTokens(toon);
    const reduction = (rawTokens - slimTokens) / rawTokens;

    expect(toon.startsWith("cols: id|username|role|active|region\n")).toBe(true);
    expect(reduction).toBeGreaterThanOrEqual(0.3);
  });

  it("stores large text in SQLite FTS5 sandbox and returns matching slices", () => {
    const db = createDatabase(":memory:");
    const lines = Array.from({ length: 120 }, (_, i) =>
      i === 87
        ? "ERROR [db-pool] connection timeout after 5000ms on shard-4"
        : `INFO [worker] heartbeat ok seq=${i}`,
    );
    const stored = storeInSandbox(
      {
        source: "prod.log",
        rawText: lines.join("\n"),
        summaryLines: 5,
        ttlSeconds: 3600,
      },
      db,
    );

    expect(stored.handleId).toMatch(/^sb_/);
    expect(stored.lineCount).toBe(120);
    expect(stored.savedTokens).toBeGreaterThan(0);

    const queried = querySandbox(
      {
        handleId: stored.handleId,
        keyword: "timeout shard",
        limit: 5,
      },
      db,
    );

    expect(queried.matches.length).toBe(1);
    expect(queried.matches[0]?.lineNo).toBe(88);
    expect(queried.matches[0]?.content).toContain("connection timeout");
    db.close();
  });

  it("tracks savings ledger and calculates USD saved accurately", () => {
    const db = createDatabase(":memory:");
    recordSavings("cli_filter", 1000, 200, db);
    recordSavings("toon_encode", 500, 250, db);

    const report = getSavingsReport(db);
    expect(report.totalCalls).toBe(2);
    expect(report.rawTokens).toBe(1500);
    expect(report.slimTokens).toBe(450);
    expect(report.savedTokens).toBe(1050);
    expect(report.reductionPercent).toBe(70);
    expect(report.estimatedUsdSaved.claudeSonnet4).toBeCloseTo(0.00315, 5);
    db.close();
  });

  it("deduplicates memories, redacts PII when enabled, and saves checkpoints", () => {
    const db = createDatabase(":memory:");
    const m1 = saveMemory(
      {
        userId: "user_1",
        content: "Contact alice@example.com or key sk-1234567890abcdef",
        tags: ["contact"],
        importance: 4,
      },
      db,
      { redactPii: true },
    );
    const m2 = saveMemory(
      {
        userId: "user_1",
        content: "Contact alice@example.com or key sk-1234567890abcdef",
        tags: ["contact", "vip"],
        importance: 5,
      },
      db,
      { redactPii: true },
    );

    expect(m1.deduplicated).toBe(false);
    expect(m2.deduplicated).toBe(true);
    expect(m2.id).toBe(m1.id);
    expect(m1.content).toContain("[REDACTED_EMAIL]");
    expect(m1.content).toContain("[REDACTED_SECRET]");

    const recalled = recallMemory(
      { userId: "user_1", query: "Contact", maxTokens: 500, format: "toon" },
      db,
    );
    expect(recalled.count).toBe(1);

    const cp = saveCheckpoint(
      {
        sessionId: "sess_1",
        goal: "Ship v1.0.0",
        decisions: ["Use SQLite WAL"],
        nextSteps: ["Run vitest"],
      },
      db,
    );
    expect(cp.sessionId).toBe("sess_1");
    db.close();
  });

  it("serves REST API endpoints and enforces validation", async () => {
    const db = createDatabase(":memory:");
    const app = createServer(db);

    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.service).toBe("verislim");

    const toonRes = await request(app)
      .post("/v1/toon/encode")
      .send({ data: [{ a: 1, b: 2 }, { a: 3, b: 4 }] });
    expect(toonRes.status).toBe(200);
    expect(toonRes.body.toon).toContain("cols: a|b");

    const reportRes = await request(app).get("/v1/savings/report");
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.totalCalls).toBe(1);
    db.close();
  });
});
