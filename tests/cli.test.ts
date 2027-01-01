import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

function stats(...args: string[]) {
  return execFileSync(process.execPath, ["--import", "tsx", "src/cli.ts", "stats", ...args], {
    encoding: "utf8",
    env: { ...process.env, VERISLIM_DB_PATH: ":memory:" },
  });
}

it("prints savings as JSON only when requested", () => {
  expect(stats()).toContain("VeriSlim Savings Report");
  expect(JSON.parse(stats("--json"))).toMatchObject({
    savedTokens: 0,
    estimatedUsdSaved: { claudeSonnet4: 0, claudeOpus4: 0, gpt4o: 0, gemini25Pro: 0 },
  });
}, 15000);
