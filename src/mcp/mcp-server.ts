import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { filterCliOutput } from "../core/cli-filter.js";
import { recallMemory, saveMemory } from "../core/memory-engine.js";
import { querySandbox, storeInSandbox } from "../core/sandbox-store.js";
import { estimateTokens, getSavingsReport, recordSavings } from "../core/token-meter.js";
import { encodeToon } from "../core/toon-encoder.js";

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "verislim",
    version: "1.0.0",
  });

  server.tool(
    "slim_cli_output",
    "Compress noisy CLI/test/build output by stripping ANSI codes, progress bars, duplicate lines, and node_modules frames.",
    {
      command: z.string().min(1),
      rawOutput: z.string(),
      maxLines: z.number().int().min(5).max(500).default(40),
    },
    async ({ command, rawOutput, maxLines }) => {
      const result = filterCliOutput(command, rawOutput, maxLines);
      recordSavings("cli_filter", result.rawTokens, result.slimTokens);
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  server.tool(
    "slim_toon_encode",
    "Encode JSON objects or uniform arrays into compact TOON tabular format to save 30%-60% of tokens.",
    {
      data: z.unknown(),
    },
    async ({ data }) => {
      const rawJson = JSON.stringify(data);
      const toon = encodeToon(data);
      const rawTokens = estimateTokens(rawJson);
      const slimTokens = estimateTokens(toon);
      recordSavings("toon_encode", rawTokens, slimTokens);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              toon,
              rawTokens,
              slimTokens,
              savedTokens: Math.max(0, rawTokens - slimTokens),
            }),
          },
        ],
      };
    },
  );

  server.tool(
    "sandbox_store",
    "Store large raw logs, API responses, or HTML in SQLite FTS5 sandbox and return only a compact handle + preview.",
    {
      source: z.string().min(1),
      rawText: z.string().min(1),
      summaryLines: z.number().int().min(1).max(100).default(8),
      ttlSeconds: z.number().int().min(60).max(2_592_000).default(86400),
    },
    async (input) => {
      const result = storeInSandbox(input);
      recordSavings("sandbox_store", result.rawTokens, result.previewTokens);
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  server.tool(
    "sandbox_query",
    "Query a stored sandbox blob by handleId and keyword to retrieve only matching lines.",
    {
      handleId: z.string().min(1),
      keyword: z.string().min(1),
      limit: z.number().int().min(1).max(100).default(10),
    },
    async (input) => {
      const result = querySandbox(input);
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  server.tool(
    "memory_save",
    "Save a deduplicated, TTL-aware memory scoped strictly to userId.",
    {
      userId: z.string().min(1),
      content: z.string().min(1),
      tags: z.array(z.string()).default([]),
      importance: z.number().int().min(1).max(5).default(3),
      ttlSeconds: z.number().int().min(60).optional(),
    },
    async (input) => {
      const result = saveMemory(input);
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  server.tool(
    "memory_recall",
    "Recall userId-scoped memories under a strict maxTokens budget in TOON or compact format.",
    {
      userId: z.string().min(1),
      query: z.string().default(""),
      maxTokens: z.number().int().min(32).max(16_000).default(800),
      format: z.enum(["toon", "compact"]).default("toon"),
    },
    async (input) => {
      const result = recallMemory(input);
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  server.tool(
    "savings_report",
    "Return total tokens saved and estimated USD saved across Claude, OpenAI, and Gemini pricing tiers.",
    {},
    async () => {
      const report = getSavingsReport();
      return {
        content: [{ type: "text", text: JSON.stringify(report) }],
      };
    },
  );

  return server;
}

export async function startMcpServer(): Promise<void> {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
