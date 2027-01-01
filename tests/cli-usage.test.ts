import { spawnSync } from "node:child_process";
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
  // Child script has no spaces so `verislim run` (which joins args through a
  // shell) does not split it. It emits many INFO lines plus one ERROR line.
  const child =
    "console.log('INFO_line_1'),console.log('INFO_line_2'),console.log('INFO_line_3')," +
    "console.log('INFO_line_4'),console.log('INFO_line_5'),console.log('INFO_line_6')," +
    "console.log('INFO_line_7'),console.log('INFO_line_8'),console.error('ERROR:something_failed')";
  const out = cli("run", "--", "node", "-e", child);
  // The savings report is printed to stderr by the `run` command.
  expect(out).toContain("[VeriSlim]");
  expect(out).toContain("tokens");
  // The filtered output keeps the error line (error lines are preserved).
  expect(out).toContain("ERROR:something_failed");
}, 30000);