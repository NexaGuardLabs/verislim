#!/usr/bin/env node
import "dotenv/config";
import { spawnSync } from "node:child_process";

function checkNodeVersion(): void {
  const versionStr = process.versions.node;
  const parts = versionStr.split(".");
  const major = Number(parts[0] ?? "0");
  const minor = Number(parts[1] ?? "0");
  if (major < 22 || (major === 22 && minor < 12)) {
    console.error(
      `[VeriSlim] Error: Node.js >= 22.12.0 is required (detected v${versionStr}).\n` +
        `Please upgrade Node.js from https://nodejs.org/ and try again.`,
    );
    process.exit(1);
  }
}

checkNodeVersion();

import { startServer } from "./api/server.js";
import { filterCliOutput } from "./core/cli-filter.js";
import { closeDefaultDb } from "./core/db.js";
import { getSavingsReport, recordSavings } from "./core/token-meter.js";
import { startMcpServer } from "./mcp/mcp-server.js";

function quoteWinArg(arg: string): string {
  if (arg.length === 0) return '""';
  if (!/[\s"&|<>()^%!;,=]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

function printUsage(): void {
  console.log(`VeriSlim v1.0.1 — AI Token-Saving Proxy & Context Engine

Usage:
  verislim serve                 Start REST API server (default PORT=3460)
  verislim mcp                   Start stdio MCP server
  verislim run -- <command>      Execute command, filter noisy output, log savings
  verislim stats [--json]        Print total tokens and USD saved`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === "--help" || cmd === "-h") {
    printUsage();
    return;
  }

  if (cmd === "serve") {
    startServer();
    return;
  }

  if (cmd === "mcp") {
    await startMcpServer();
    return;
  }

  if (cmd === "stats") {
    const report = getSavingsReport();
    if (args.includes("--json")) {
      console.log(JSON.stringify(report));
      closeDefaultDb();
      return;
    }
    console.log(`VeriSlim Savings Report`);
    console.log(`-----------------------`);
    console.log(`Calls:         ${report.totalCalls}`);
    console.log(`Raw Tokens:    ${report.rawTokens.toLocaleString()}`);
    console.log(`Slim Tokens:   ${report.slimTokens.toLocaleString()}`);
    console.log(`Saved Tokens:  ${report.savedTokens.toLocaleString()} (${report.reductionPercent}%)`);
    console.log(`Est. USD Saved:`);
    console.log(`  Claude Sonnet 4: $${report.estimatedUsdSaved.claudeSonnet4.toFixed(4)}`);
    console.log(`  Claude Opus 4:   $${report.estimatedUsdSaved.claudeOpus4.toFixed(4)}`);
    console.log(`  GPT-4o:          $${report.estimatedUsdSaved.gpt4o.toFixed(4)}`);
    console.log(`  Gemini 2.5 Pro:  $${report.estimatedUsdSaved.gemini25Pro.toFixed(4)}`);
    closeDefaultDb();
    return;
  }

  if (cmd === "run") {
    const dashIndex = args.indexOf("--");
    const commandParts = dashIndex >= 0 ? args.slice(dashIndex + 1) : args.slice(1);
    if (commandParts.length === 0) {
      console.error("[VeriSlim] Error: provide a command after `verislim run -- <command>`");
      process.exit(1);
    }

    const fullCommand = commandParts.join(" ");
    // Several arguments are passed through unchanged, without a shell.
    // One argument is a shell command line. Windows keeps the shell so
    // that .cmd shims such as npm still start, quoting individual args.
    const options = { encoding: "utf8" as const, maxBuffer: 20 * 1024 * 1024 };
    const [file = "", ...rest] = commandParts;
    const proc =
      commandParts.length === 1
        ? spawnSync(fullCommand, { ...options, shell: true })
        : process.platform === "win32"
          ? spawnSync(commandParts.map(quoteWinArg).join(" "), { ...options, shell: true })
          : spawnSync(file, rest, options);
    if (proc.error) {
      console.error(`[VeriSlim] Could not run command: ${proc.error.message}`);
    }

    const combined = `${proc.stdout ?? ""}${proc.stderr ? `\n${proc.stderr}` : ""}`.trimEnd();
    const filtered = filterCliOutput(fullCommand, combined);
    recordSavings("cli_run", filtered.rawTokens, filtered.slimTokens);

    if (filtered.slimOutput) {
      console.log(filtered.slimOutput);
    }
    console.error(
      `[VeriSlim] ${filtered.rawTokens} -> ${filtered.slimTokens} tokens (saved ${filtered.savedTokens})`,
    );
    closeDefaultDb();
    process.exit(proc.status ?? 1);
  }

  console.error(`[VeriSlim] Unknown command: ${cmd}`);
  printUsage();
  process.exit(1);
}

main().catch((err) => {
  console.error("[VeriSlim] Fatal error:", err);
  process.exit(1);
});
