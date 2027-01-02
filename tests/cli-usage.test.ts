import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

function cli(...args: string[]) {
  const res = spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], {
    encoding: "utf8",
    env: { ...process.env, VERISLIM_DB_PATH: ":memory:" },
  });
  return `${res.stdout ?? ""}${res.stderr ?? ""}`;
}

it("prints usage with the real command names when invoked with no arguments", () => {
  const out = cli();
  expect(out).toContain("VeriSlim v1.0.1");
  expect(out).toContain("verislim serve");
  expect(out).toContain("verislim mcp");
  expect(out).toContain("verislim run --");
  expect(out).toContain("verislim stats");
}, 15000);

it("prints usage when asked for --help", () => {
  const out = cli("--help");
  expect(out).toContain("Usage:");
  expect(out).toContain("verislim serve");
}, 15000);

it("run filters noisy output, keeps error lines, and reports a savings line", () => {
  // Use a temp .mjs file so `verislim run` (which joins args and passes them to
  // the platform shell) doesn't hit /bin/sh syntax errors on unquoted parens.
  const scriptPath = join(tmpdir(), `verislim-cli-test-${process.pid}.mjs`);
  writeFileSync(
    scriptPath,
    [
      "for (let i = 1; i <= 8; i++) console.log(`INFO_line_${i}`);",
      "console.error('ERROR:something_failed');",
    ].join("\n"),
    "utf8",
  );
  try {
    const out = cli("run", "--", "node", scriptPath);
    // The savings report is printed to stderr by the `run` command.
    expect(out).toContain("[VeriSlim]");
    expect(out).toContain("tokens");
    // The filtered output keeps the error line (error lines are preserved).
    expect(out).toContain("ERROR:something_failed");
  } finally {
    rmSync(scriptPath, { force: true });
  }
}, 30000);