import "dotenv/config";
import type Database from "better-sqlite3";
import cors from "cors";
import { createHash, timingSafeEqual } from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import type { Server } from "node:http";
import { ZodError } from "zod";
import {
  CheckpointSaveInput,
  CompressCliInput,
  MemoryRecallInput,
  MemorySaveInput,
  SandboxQueryInput,
  SandboxStoreInput,
  ToonEncodeInput,
} from "../contracts/schemas.js";
import { filterCliOutput } from "../core/cli-filter.js";
import { recallMemory, saveCheckpoint, saveMemory } from "../core/memory-engine.js";
import { querySandbox, storeInSandbox } from "../core/sandbox-store.js";
import { estimateTokens, getSavingsReport, recordSavings } from "../core/token-meter.js";
import { encodeToon } from "../core/toon-encoder.js";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);
const digest = (value: string) => createHash("sha256").update(value).digest();

export function resolveBindHost(env: Record<string, string | undefined> = process.env): string {
  const host = env["HOST"]?.trim() || "127.0.0.1";
  if (!LOOPBACK_HOSTS.has(host) && !env["VERISLIM_API_KEY"]?.trim()) {
    throw new Error(`Refusing to bind to ${host} without VERISLIM_API_KEY configured`);
  }
  return host;
}

function bearerAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const apiKey = process.env.VERISLIM_API_KEY?.trim();
  if (!apiKey) {
    next();
    return;
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization Bearer token" });
    return;
  }

  const token = header.slice("Bearer ".length).trim();
  if (!timingSafeEqual(digest(token), digest(apiKey))) {
    res.status(403).json({ error: "Invalid API key" });
    return;
  }
  next();
}

export function createServer(customDb?: Database.Database): express.Express {
  const app = express();
  app.use(helmet());
  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  if (corsOrigin) {
    app.use(cors({ origin: corsOrigin }));
  }
  app.use(express.json({ limit: "5mb" }));

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "verislim",
      version: "1.0.0",
      node: process.versions.node,
    });
  });

  app.use("/v1", bearerAuthMiddleware);

  app.post("/v1/cli/compress", (req, res, next) => {
    try {
      const input = CompressCliInput.parse(req.body);
      const result = filterCliOutput(input.command, input.rawOutput, input.maxLines);
      recordSavings("cli_filter", result.rawTokens, result.slimTokens, customDb);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/v1/toon/encode", (req, res, next) => {
    try {
      const input = ToonEncodeInput.parse(req.body);
      const rawJson = JSON.stringify(input.data);
      const toon = encodeToon(input.data);
      const rawTokens = estimateTokens(rawJson);
      const slimTokens = estimateTokens(toon);
      const savedTokens = Math.max(0, rawTokens - slimTokens);
      recordSavings("toon_encode", rawTokens, slimTokens, customDb);
      res.json({ toon, rawTokens, slimTokens, savedTokens });
    } catch (err) {
      next(err);
    }
  });

  app.post("/v1/sandbox/store", (req, res, next) => {
    try {
      const input = SandboxStoreInput.parse(req.body);
      const result = storeInSandbox(input, customDb);
      recordSavings("sandbox_store", result.rawTokens, result.previewTokens, customDb);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/v1/sandbox/query", (req, res, next) => {
    try {
      const input = SandboxQueryInput.parse(req.body);
      const result = querySandbox(input, customDb);
      res.json(result);
    } catch (err) {
      if (err instanceof Error && err.message.includes("not found")) {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  app.post("/v1/memory/save", (req, res, next) => {
    try {
      const input = MemorySaveInput.parse(req.body);
      const result = saveMemory(input, customDb);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/v1/memory/recall", (req, res, next) => {
    try {
      const input = MemoryRecallInput.parse(req.body);
      const result = recallMemory(input, customDb);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/v1/checkpoint/save", (req, res, next) => {
    try {
      const input = CheckpointSaveInput.parse(req.body);
      const result = saveCheckpoint(input, customDb);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/v1/savings/report", (_req, res, next) => {
    try {
      const report = getSavingsReport(customDb);
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: "Validation error", details: err.flatten() });
      return;
    }
    const message = err instanceof Error ? err.message : "Internal server error";
    res.status(500).json({ error: message });
  });

  return app;
}

export function startServer(port = Number(process.env.PORT ?? 3460)): Server {
  const host = resolveBindHost();
  const app = createServer();
  return app.listen(port, host, () => {
    console.log(`VeriSlim REST API listening on ${host}:${port}`);
  });
}

// Allow direct execution via `tsx watch src/api/server.ts`
const isDirectRun =
  process.argv[1]?.endsWith("server.ts") || process.argv[1]?.endsWith("server.js");
if (isDirectRun) {
  startServer();
}
