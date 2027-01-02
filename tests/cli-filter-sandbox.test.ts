import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { filterCliOutput } from "../src/core/cli-filter.js";
import { createDatabase } from "../src/core/db.js";
import { querySandbox, readSandboxLines, storeInSandbox } from "../src/core/sandbox-store.js";

function runCli(args: string[], envOverrides: Record<string, string> = {}) {
  return spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], {
    encoding: "utf8",
    env: { ...process.env, VERISLIM_DB_PATH: ":memory:", ...envOverrides },
  });
}

describe("CLI Filter & Sandbox Phase 1", () => {
  it("keeps middle error/fail/warn lines with context and reports omitted matches", () => {
    const lines: string[] = [];
    for (let i = 1; i <= 100; i += 1) {
      if (i === 50) {
        lines.push("context before error");
        lines.push("ERROR: database connection failed at line 50");
        lines.push("context after error");
      } else if (i >= 60 && i <= 80 && i % 2 === 0) {
        lines.push(`WARN: minor issue #${i}`);
      } else {
        lines.push(`INFO: routine step ${i}`);
      }
    }
    const res = filterCliOutput("npm test", lines.join("\n"), { maxLines: 20, contextLines: 1 });
    expect(res.truncated).toBe(true);
    expect(res.slimLines).toBeLessThanOrEqual(20);
    expect(res.slimOutput).toContain("ERROR: database connection failed at line 50");
    expect(res.slimOutput).toContain("context before error");
    expect(res.slimOutput).toContain("context after error");
    expect(res.omittedMatches).toBeGreaterThan(0);
    expect(res.slimOutput).toContain("error/warn matches omitted");
  });

  it("redacts PII when storing in sandbox if REDACT_PII=true and retrieves lines by range", () => {
    const db = createDatabase(":memory:");
    const raw = [
      "line 1: starting",
      "line 2: user email alice@example.com",
      "line 3: token sk-1234567890abcdef",
      "line 4: done",
    ].join("\n");

    const stored = storeInSandbox(
      { source: "test-cmd", rawText: raw, summaryLines: 2, ttlSeconds: 600 },
      db,
      { redactPii: true },
    );
    expect(stored.preview).not.toContain("alice@example.com");
    expect(stored.preview).toContain("[REDACTED_EMAIL]");

    const slice = readSandboxLines(stored.handleId, 2, 3, db);
    expect(slice.matches).toHaveLength(2);
    expect(slice.matches[0]?.content).toContain("[REDACTED_EMAIL]");
    expect(slice.matches[1]?.content).toContain("[REDACTED_SECRET]");

    const queried = querySandbox({ handleId: stored.handleId, keyword: "REDACTED_SECRET", limit: 5 }, db);
    expect(queried.matches.length).toBe(1);
    db.close();
  });

  it("saves truncated output from `verislim run` and retrieves it via `verislim sandbox`", () => {
    const dbFile = join(tmpdir(), `verislim-sb-cli-${process.pid}.db`);
    try {
      const res = runCli(
        [
          "run",
          "--",
          "node",
          "-e",
          "for (let i=1;i<=70;i++) console.log(i===35 ? 'ERROR:middle_boom' : 'INFO_line_'+i);",
        ],
        { VERISLIM_DB_PATH: dbFile },
      );
      expect(res.status).toBe(0);
      const combined = `${res.stdout ?? ""}${res.stderr ?? ""}`;
      expect(combined).toContain("ERROR:middle_boom");
      const match = combined.match(/Handle:\s*(sb_[a-f0-9]+)/);
      expect(match).not.toBeNull();
      const handleId = match?.[1] ?? "";

      const readRes = runCli(["sandbox", handleId, "--lines", "34-36"], {
        VERISLIM_DB_PATH: dbFile,
      });
      expect(readRes.status).toBe(0);
      expect(readRes.stdout).toContain("35: ERROR:middle_boom");
    } finally {
      rmSync(dbFile, { force: true });
      rmSync(`${dbFile}-wal`, { force: true });
      rmSync(`${dbFile}-shm`, { force: true });
    }
  }, 30000);

  it("supports --raw and preserves non-zero exit code", () => {
    const res = runCli([
      "run",
      "--raw",
      "--",
      "node",
      "-e",
      "for (let i=1;i<=60;i++) console.log('RAW_LINE_'+i); process.exit(7);",
    ]);
    expect(res.status).toBe(7);
    expect(res.stdout).toContain("RAW_LINE_1");
    expect(res.stdout).toContain("RAW_LINE_30");
    expect(res.stdout).toContain("RAW_LINE_60");
  }, 30000);

  it("handles output exceeding VERISLIM_MAX_BUFFER without crashing", () => {
    const res = runCli(
      ["run", "--", "node", "-e", "console.log('X'.repeat(1024));"],
      { VERISLIM_MAX_BUFFER: "256" },
    );
    const combined = `${res.stdout ?? ""}${res.stderr ?? ""}`;
    expect(combined).toContain("Output exceeded buffer limit");
  }, 30000);
});
