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
import { querySandbox, readSandboxLines, storeInSandbox } from "./core/sandbox-store.js";
import { getSavingsReport, recordSavings } from "./core/token-meter.js";
import { startMcpServer } from "./mcp/mcp-server.js";

function quoteWinArg(arg: string): string {
  if (arg.length === 0) return '""';
  if (!/[\s"&|<>()^%!;,=]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

export function isWatchOrFollowCommand(commandParts: string[]): boolean {
  const tokens = commandParts
    .flatMap((part) => part.split(/\s+/))
    .map((t) => t.toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return false;
  const bin = tokens[0] ?? "";
  if (bin === "watch") return true;
  if (tokens.includes("--watch") || tokens.includes("--follow")) return true;
  if (
    (bin === "tail" || bin === "docker" || bin === "kubectl" || bin === "journalctl") &&
    tokens.includes("-f")
  ) {
    return true;
  }
  return false;
}

export function hasVerboseFlag(commandParts: string[]): boolean {
  const tokens = commandParts.flatMap((part) => part.split(/\s+/));
  return tokens.some((t) => /^-(v+)$/.test(t) || t === "--verbose" || t === "--debug");
}

function printUsage(): void {
  console.log(`VeriSlim v1.1.0 — AI Token-Saving Proxy & Context Engine

Usage:
  verislim serve                            Start REST API server (default PORT=3460)
  verislim mcp                              Start stdio MCP server
  verislim run [--raw] -- <command>         Execute command, filter noisy output, log savings
  verislim sandbox <handle> [kw|--lines a-b] Retrieve stored lines from sandbox
  verislim stats [--json]                   Print total tokens and USD saved`);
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

  if (cmd === "sandbox") {
    const handleId = args[1];
    if (!handleId) {
      console.error("[VeriSlim] Error: provide a sandbox handleId: verislim sandbox <handleId> [keyword|--lines 1-50]");
      process.exit(1);
    }
    const linesFlagIdx = args.indexOf("--lines");
    if (linesFlagIdx >= 0) {
      const range = args[linesFlagIdx + 1] ?? "1-50";
      const [startStr, endStr] = range.split("-");
      const start = Number(startStr || "1");
      const end = Number(endStr || String(start + 49));
      const res = readSandboxLines(handleId, start, end);
      for (const m of res.matches) {
        console.log(`${m.lineNo}: ${m.content}`);
      }
      closeDefaultDb();
      return;
    }
    const keyword = args.slice(2).join(" ").trim();
    if (!keyword) {
      const res = readSandboxLines(handleId, 1, 50);
      for (const m of res.matches) {
        console.log(`${m.lineNo}: ${m.content}`);
      }
      closeDefaultDb();
      return;
    }
    const res = querySandbox({ handleId, keyword, limit: 25 });
    for (const m of res.matches) {
      console.log(`${m.lineNo}: ${m.content}`);
    }
    closeDefaultDb();
    return;
  }

  if (cmd === "run") {
    const dashIndex = args.indexOf("--");
    const preArgs = dashIndex >= 0 ? args.slice(1, dashIndex) : [];
    const rawFlag = preArgs.includes("--raw");
    const commandParts =
      dashIndex >= 0
        ? args.slice(dashIndex + 1)
        : args.slice(1).filter((a) => a !== "--raw");
    const useRaw = rawFlag || (dashIndex < 0 && args.slice(1).includes("--raw"));
    if (commandParts.length === 0) {
      console.error("[VeriSlim] Error: provide a command after `verislim run -- <command>`");
      process.exit(1);
    }

    const fullCommand = commandParts.join(" ");
    const [file = "", ...rest] = commandParts;

    // Watch/follow commands never terminate on their own; stream directly so we never hang.
    if (useRaw || isWatchOrFollowCommand(commandParts)) {
      if (!useRaw) {
        console.error("[VeriSlim] Watch/follow command detected; streaming raw output.");
      }
      const streamOpts = { stdio: "inherit" as const };
      const proc =
        commandParts.length === 1
          ? spawnSync(fullCommand, { ...streamOpts, shell: true })
          : process.platform === "win32"
            ? spawnSync(commandParts.map(quoteWinArg).join(" "), { ...streamOpts, shell: true })
            : spawnSync(file, rest, streamOpts);
      if (proc.error) {
        console.error(`[VeriSlim] Could not run command: ${proc.error.message}`);
      }
      closeDefaultDb();
      process.exit(proc.status ?? 1);
    }

    const envBuf = Number(process.env.VERISLIM_MAX_BUFFER ?? "");
    const maxBuffer = Number.isFinite(envBuf) && envBuf > 0 ? envBuf : 20 * 1024 * 1024;
    // Several arguments are passed through unchanged, without a shell.
    // One argument is a shell command line. Windows keeps the shell so
    // that .cmd shims such as npm still start, quoting individual args.
    const options = { encoding: "utf8" as const, maxBuffer };
    const proc =
      commandParts.length === 1
        ? spawnSync(fullCommand, { ...options, shell: true })
        : process.platform === "win32"
          ? spawnSync(commandParts.map(quoteWinArg).join(" "), { ...options, shell: true })
          : spawnSync(file, rest, options);

    const errCode = (proc.error as NodeJS.ErrnoException | undefined)?.code;
    if (proc.error && errCode !== "ENOBUFS") {
      console.error(`[VeriSlim] Could not run command: ${proc.error.message}`);
    } else if (errCode === "ENOBUFS") {
      console.error("[VeriSlim] Output exceeded buffer limit; filtering captured output.");
    }

    const combined = `${proc.stdout ?? ""}${proc.stderr ? `\n${proc.stderr}` : ""}`.trimEnd();
    const maxLines = hasVerboseFlag(commandParts) ? 200 : 40;

    try {
      const filtered = filterCliOutput(fullCommand, combined, { maxLines });
      recordSavings("cli_run", filtered.rawTokens, filtered.slimTokens);

      if (filtered.slimOutput) {
        console.log(filtered.slimOutput);
      }
      if (filtered.truncated && combined.length > 0) {
        const sb = storeInSandbox({
          source: fullCommand,
          rawText: combined,
          summaryLines: 8,
          ttlSeconds: 86400,
        });
        console.error(
          `[VeriSlim] Full output saved (${sb.lineCount} lines). Handle: ${sb.handleId} — retrieve with: verislim sandbox ${sb.handleId} --lines 1-50`,
        );
      }
      console.error(
        `[VeriSlim] ${filtered.rawTokens} -> ${filtered.slimTokens} tokens (saved ${filtered.savedTokens})`,
      );
    } catch (filterErr) {
      // Fallback: if filtering fails, return raw output and keep the exit code.
      console.error(
        `[VeriSlim] Filter failed (${filterErr instanceof Error ? filterErr.message : String(filterErr)}); returning raw output.`,
      );
      if (combined) {
        console.log(combined);
      }
    }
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
