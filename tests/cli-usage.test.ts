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
  return {
    status: res.status,
    output: `${res.stdout ?? ""}${res.stderr ?? ""}`,
  };
}

it("prints usage with the real command names when invoked with no arguments", () => {
  const { output } = cli();
  expect(output).toContain("VeriSlim v1.0.2");
  expect(output).toContain("verislim serve");
  expect(output).toContain("verislim mcp");
  expect(output).toContain("verislim run [--raw] --");
  expect(output).toContain("verislim stats");
}, 30000);

it("prints usage when asked for --help", () => {
  const { output } = cli("--help");
  expect(output).toContain("Usage:");
  expect(output).toContain("verislim serve");
}, 30000);

it("run filters noisy output, keeps error lines, and reports a savings line", () => {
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
    const { status, output } = cli("run", "--", "node", scriptPath);
    expect(status).toBe(0);
    expect(output).toContain("[VeriSlim]");
    expect(output).toContain("tokens");
    expect(output).toContain("ERROR:something_failed");
  } finally {
    rmSync(scriptPath, { force: true });
  }
}, 30000);

it("run passes arguments with spaces and brackets", () => {
  const { status, output } = cli(
    "run",
    "--",
    "node",
    "-e",
    "console.log('hello (world) [ok]')",
  );
  expect(status).toBe(0);
  expect(output).toContain("hello (world) [ok]");
}, 30000);

it("run executes a single piped command via shell", () => {
  const { status, output } = cli("run", "--", "echo hello_pipe | node -e \"let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>console.log(s.trim().toUpperCase()))\"");
  expect(status).toBe(0);
  expect(output).toContain("HELLO_PIPE");
}, 30000);

it("run executes npm --version", () => {
  const { status, output } = cli("run", "--", "npm", "--version");
  expect(status).toBe(0);
  expect(output).toMatch(/\d+\.\d+\.\d+/);
}, 30000);
