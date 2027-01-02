import type Database from "better-sqlite3";
import crypto from "node:crypto";
import { getDb } from "./db.js";
import { SystemClock, type Clock, type PiiRedactor } from "./env.js";
import { redactPii } from "./memory-engine.js";
import { estimateTokens } from "./token-meter.js";
import type { SandboxQueryInputType, SandboxStoreInputType } from "../contracts/schemas.js";

const DEFAULT_CLOCK = new SystemClock();
const DEFAULT_REDACTOR: PiiRedactor = { redact: redactPii };

export interface SandboxStoreResult {
  handleId: string;
  source: string;
  lineCount: number;
  preview: string;
  rawTokens: number;
  previewTokens: number;
  savedTokens: number;
}

export interface SandboxMatch {
  lineNo: number;
  content: string;
}

export interface SandboxQueryResult {
  handleId: string;
  keyword: string;
  matches: SandboxMatch[];
  returnedTokens: number;
}

function purgeExpiredBlobs(db: Database.Database, clock: Clock = DEFAULT_CLOCK): void {
  const now = clock.now();
  const expired = db
    .prepare("SELECT handle_id FROM sandbox_blobs WHERE expires_at <= ?")
    .all(now) as { handle_id: string }[];

  if (expired.length === 0) return;

  const delFts = db.prepare("DELETE FROM sandbox_lines_fts WHERE handle_id = ?");
  const delBlob = db.prepare("DELETE FROM sandbox_blobs WHERE handle_id = ?");
  const tx = db.transaction((ids: { handle_id: string }[]) => {
    for (const row of ids) {
      delFts.run(row.handle_id);
      delBlob.run(row.handle_id);
    }
  });
  tx(expired);
}

export function storeInSandbox(
  input: SandboxStoreInputType,
  customDb?: Database.Database,
  options?: { redactPii?: boolean; clock?: Clock; redactor?: PiiRedactor },
): SandboxStoreResult {
  const db = getDb(customDb);
  const clock = options?.clock ?? DEFAULT_CLOCK;
  const redactor = options?.redactor ?? DEFAULT_REDACTOR;
  purgeExpiredBlobs(db, clock);

  const shouldRedact = options?.redactPii ?? process.env.REDACT_PII === "true";
  const safeText = shouldRedact ? redactor.redact(input.rawText) : input.rawText;

  const handleId = `sb_${crypto.randomBytes(6).toString("hex")}`;
  const lines = safeText.split(/\r?\n/);
  const lineCount = lines.length;
  const rawTokens = estimateTokens(safeText);
  const preview = lines.slice(0, input.summaryLines).join("\n");
  const previewTokens = estimateTokens(preview);
  const savedTokens = Math.max(0, rawTokens - previewTokens);
  const now = clock.now();
  const expiresAt = now + input.ttlSeconds * 1000;

  const insertBlob = db.prepare(`
    INSERT INTO sandbox_blobs (handle_id, source, raw_text, line_count, raw_tokens, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertFts = db.prepare(`
    INSERT INTO sandbox_lines_fts (handle_id, line_no, content)
    VALUES (?, ?, ?)
  `);

  const tx = db.transaction(() => {
    insertBlob.run(handleId, input.source, safeText, lineCount, rawTokens, expiresAt, now);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? "";
      if (line.trim().length > 0) {
        insertFts.run(handleId, i + 1, line);
      }
    }
  });
  tx();

  return {
    handleId,
    source: input.source,
    lineCount,
    preview,
    rawTokens,
    previewTokens,
    savedTokens,
  };
}

export function readSandboxLines(
  handleId: string,
  startLine = 1,
  endLine = 50,
  customDb?: Database.Database,
  options?: { clock?: Clock },
): { handleId: string; totalLines: number; matches: SandboxMatch[] } {
  const db = getDb(customDb);
  purgeExpiredBlobs(db, options?.clock ?? DEFAULT_CLOCK);

  const blob = db
    .prepare("SELECT handle_id, raw_text FROM sandbox_blobs WHERE handle_id = ?")
    .get(handleId) as { handle_id: string; raw_text: string } | undefined;

  if (!blob) {
    throw new Error(`Sandbox handle not found or expired: ${handleId}`);
  }

  const lines = blob.raw_text.split(/\r?\n/);
  const from = Math.max(1, Math.floor(startLine));
  const to = Math.min(lines.length, Math.max(from, Math.floor(endLine)));
  const matches: SandboxMatch[] = [];
  for (let i = from; i <= to; i += 1) {
    matches.push({ lineNo: i, content: lines[i - 1] ?? "" });
  }

  return { handleId, totalLines: lines.length, matches };
}

function buildSafeFtsQuery(keyword: string): string {
  const terms = keyword
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map((t) => `"${t.replace(/"/g, '""')}"`);
  return terms.join(" AND ");
}

export function querySandbox(
  input: SandboxQueryInputType,
  customDb?: Database.Database,
  options?: { clock?: Clock },
): SandboxQueryResult {
  const db = getDb(customDb);
  purgeExpiredBlobs(db, options?.clock ?? DEFAULT_CLOCK);

  const blob = db
    .prepare("SELECT handle_id, raw_text FROM sandbox_blobs WHERE handle_id = ?")
    .get(input.handleId) as { handle_id: string; raw_text: string } | undefined;

  if (!blob) {
    throw new Error(`Sandbox handle not found or expired: ${input.handleId}`);
  }

  let matches: SandboxMatch[] = [];
  const ftsQuery = buildSafeFtsQuery(input.keyword);

  if (ftsQuery.length > 0) {
    try {
      matches = db
        .prepare(
          `
          SELECT line_no AS lineNo, content
          FROM sandbox_lines_fts
          WHERE handle_id = ? AND sandbox_lines_fts MATCH ?
          ORDER BY line_no ASC
          LIMIT ?
        `,
        )
        .all(input.handleId, ftsQuery, input.limit) as SandboxMatch[];
    } catch {
      matches = [];
    }
  }

  // Fallback substring match if FTS tokenization missed punctuation/partial tokens
  if (matches.length === 0) {
    const needle = input.keyword.toLowerCase();
    const lines = blob.raw_text.split(/\r?\n/);
    for (let i = 0; i < lines.length && matches.length < input.limit; i += 1) {
      const line = lines[i] ?? "";
      if (line.toLowerCase().includes(needle)) {
        matches.push({ lineNo: i + 1, content: line });
      }
    }
  }

  const returnedText = matches.map((m) => `${m.lineNo}: ${m.content}`).join("\n");

  return {
    handleId: input.handleId,
    keyword: input.keyword,
    matches,
    returnedTokens: estimateTokens(returnedText),
  };
}
