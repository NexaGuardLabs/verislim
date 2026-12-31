import type Database from "better-sqlite3";
import { getDb } from "./db.js";

export interface SavingsEntry {
  id: number;
  toolName: string;
  rawTokens: number;
  slimTokens: number;
  savedTokens: number;
  createdAt: number;
}

export interface ToolSavingsBreakdown {
  toolName: string;
  calls: number;
  rawTokens: number;
  slimTokens: number;
  savedTokens: number;
}

export interface SavingsReport {
  totalCalls: number;
  rawTokens: number;
  slimTokens: number;
  savedTokens: number;
  reductionPercent: number;
  estimatedUsdSaved: {
    claudeSonnet4: number;
    claudeOpus4: number;
    gpt4o: number;
    gemini25Pro: number;
  };
  byTool: ToolSavingsBreakdown[];
}

// Input token pricing per 1,000,000 tokens (USD)
const PRICING_PER_MILLION = {
  claudeSonnet4: 3.0,
  claudeOpus4: 15.0,
  gpt4o: 2.5,
  gemini25Pro: 1.25,
} as const;

/**
 * Fast zero-dependency token estimator (~4 chars/token with code/JSON punctuation adjustment).
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  const base = Math.ceil(text.length / 4);
  const symbolMatches = text.match(/[{}\[\]():;,"'=<>/\\|]/g);
  const symbolCount = symbolMatches ? symbolMatches.length : 0;
  const symbolAdjustment = Math.floor(symbolCount * 0.15);
  return Math.max(1, base + symbolAdjustment);
}

export function recordSavings(
  toolName: string,
  rawTokens: number,
  slimTokens: number,
  customDb?: Database.Database,
): SavingsEntry {
  const db = getDb(customDb);
  const safeRaw = Math.max(0, Math.round(rawTokens));
  const safeSlim = Math.max(0, Math.round(slimTokens));
  const savedTokens = Math.max(0, safeRaw - safeSlim);
  const createdAt = Date.now();

  const stmt = db.prepare(`
    INSERT INTO savings_log (tool_name, raw_tokens, slim_tokens, saved_tokens, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const info = stmt.run(toolName, safeRaw, safeSlim, savedTokens, createdAt);

  return {
    id: Number(info.lastInsertRowid),
    toolName,
    rawTokens: safeRaw,
    slimTokens: safeSlim,
    savedTokens,
    createdAt,
  };
}

export function getSavingsReport(customDb?: Database.Database): SavingsReport {
  const db = getDb(customDb);

  const totalsRow = db
    .prepare(
      `
      SELECT
        COUNT(*) AS totalCalls,
        COALESCE(SUM(raw_tokens), 0) AS rawTokens,
        COALESCE(SUM(slim_tokens), 0) AS slimTokens,
        COALESCE(SUM(saved_tokens), 0) AS savedTokens
      FROM savings_log
    `,
    )
    .get() as {
    totalCalls: number;
    rawTokens: number;
    slimTokens: number;
    savedTokens: number;
  };

  const byToolRows = db
    .prepare(
      `
      SELECT
        tool_name AS toolName,
        COUNT(*) AS calls,
        COALESCE(SUM(raw_tokens), 0) AS rawTokens,
        COALESCE(SUM(slim_tokens), 0) AS slimTokens,
        COALESCE(SUM(saved_tokens), 0) AS savedTokens
      FROM savings_log
      GROUP BY tool_name
      ORDER BY savedTokens DESC
    `,
    )
    .all() as ToolSavingsBreakdown[];

  const reductionPercent =
    totalsRow.rawTokens > 0
      ? Number(((totalsRow.savedTokens / totalsRow.rawTokens) * 100).toFixed(2))
      : 0;

  const roundUsd = (tokens: number, ratePerMillion: number): number =>
    Number(((tokens / 1_000_000) * ratePerMillion).toFixed(6));

  return {
    totalCalls: totalsRow.totalCalls,
    rawTokens: totalsRow.rawTokens,
    slimTokens: totalsRow.slimTokens,
    savedTokens: totalsRow.savedTokens,
    reductionPercent,
    estimatedUsdSaved: {
      claudeSonnet4: roundUsd(totalsRow.savedTokens, PRICING_PER_MILLION.claudeSonnet4),
      claudeOpus4: roundUsd(totalsRow.savedTokens, PRICING_PER_MILLION.claudeOpus4),
      gpt4o: roundUsd(totalsRow.savedTokens, PRICING_PER_MILLION.gpt4o),
      gemini25Pro: roundUsd(totalsRow.savedTokens, PRICING_PER_MILLION.gemini25Pro),
    },
    byTool: byToolRows,
  };
}
