import type Database from "better-sqlite3";
import crypto from "node:crypto";
import { getDb } from "./db.js";
import { SystemClock, type Clock, type PiiRedactor } from "./env.js";
import { estimateTokens } from "./token-meter.js";
import type {
  CheckpointSaveInputType,
  MemoryRecallInputType,
  MemorySaveInputType,
} from "../contracts/schemas.js";

const DEFAULT_CLOCK = new SystemClock();

export class RegexPiiRedactor implements PiiRedactor {
  redact(text: string): string {
    return redactPii(text);
  }
}

const DEFAULT_REDACTOR = new RegexPiiRedactor();

export interface MemorySaveResult {
  id: string;
  userId: string;
  content: string;
  tags: string[];
  importance: number;
  tokens: number;
  deduplicated: boolean;
}

export interface MemoryItem {
  id: string;
  userId: string;
  content: string;
  tags: string[];
  importance: number;
  tokens: number;
  createdAt: number;
}

export interface MemoryRecallResult {
  userId: string;
  format: "toon" | "compact";
  count: number;
  maxTokens: number;
  usedTokens: number;
  output: string;
  items: MemoryItem[];
}

export interface CheckpointRecord {
  sessionId: string;
  goal: string;
  decisions: string[];
  nextSteps: string[];
  updatedAt: number;
}

export function redactPii(text: string): string {
  return text
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]")
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]")
    .replace(/\b(?:sk|pk|ghp|xoxb|xoxp)-[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_SECRET]")
    .replace(/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g, "[REDACTED_PHONE]");
}

function purgeExpiredMemories(db: Database.Database, clock: Clock = DEFAULT_CLOCK): void {
  const now = clock.now();
  const expired = db
    .prepare("SELECT id FROM memories WHERE expires_at IS NOT NULL AND expires_at <= ?")
    .all(now) as { id: string }[];

  if (expired.length === 0) return;

  const delFts = db.prepare("DELETE FROM memories_fts WHERE id = ?");
  const delMem = db.prepare("DELETE FROM memories WHERE id = ?");
  const tx = db.transaction((rows: { id: string }[]) => {
    for (const r of rows) {
      delFts.run(r.id);
      delMem.run(r.id);
    }
  });
  tx(expired);
}

export function saveMemory(
  input: MemorySaveInputType,
  customDb?: Database.Database,
  options?: { redactPii?: boolean; clock?: Clock; redactor?: PiiRedactor },
): MemorySaveResult {
  const db = getDb(customDb);
  const clock = options?.clock ?? DEFAULT_CLOCK;
  const redactor = options?.redactor ?? DEFAULT_REDACTOR;
  purgeExpiredMemories(db, clock);

  const shouldRedact = options?.redactPii ?? process.env.REDACT_PII === "true";
  const finalContent = shouldRedact ? redactor.redact(input.content) : input.content;
  const contentHash = crypto.createHash("sha256").update(finalContent).digest("hex");
  const tagsJson = JSON.stringify(input.tags);
  const tokens = estimateTokens(finalContent);
  const now = clock.now();
  const expiresAt = input.ttlSeconds !== undefined ? now + input.ttlSeconds * 1000 : null;

  const existing = db
    .prepare("SELECT id, importance FROM memories WHERE user_id = ? AND content_hash = ?")
    .get(input.userId, contentHash) as { id: string; importance: number } | undefined;

  if (existing) {
    const newImportance = Math.max(existing.importance, input.importance);
    db.prepare(
      "UPDATE memories SET tags = ?, importance = ?, expires_at = ? WHERE id = ?",
    ).run(tagsJson, newImportance, expiresAt, existing.id);

    return {
      id: existing.id,
      userId: input.userId,
      content: finalContent,
      tags: input.tags,
      importance: newImportance,
      tokens,
      deduplicated: true,
    };
  }

  const id = `mem_${crypto.randomBytes(6).toString("hex")}`;
  const tx = db.transaction(() => {
    db.prepare(
      `
      INSERT INTO memories (id, user_id, content, content_hash, tags, importance, tokens, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(id, input.userId, finalContent, contentHash, tagsJson, input.importance, tokens, expiresAt, now);

    db.prepare(
      `
      INSERT INTO memories_fts (id, user_id, content, tags)
      VALUES (?, ?, ?, ?)
    `,
    ).run(id, input.userId, finalContent, input.tags.join(" "));
  });
  tx();

  return {
    id,
    userId: input.userId,
    content: finalContent,
    tags: input.tags,
    importance: input.importance,
    tokens,
    deduplicated: false,
  };
}

function buildSafeFtsTerms(query: string): string {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map((t) => `"${t.replace(/"/g, '""')}"`);
  return terms.join(" OR ");
}

function formatMemoryLine(item: MemoryItem, format: "toon" | "compact"): string {
  const safeContent = item.content.replace(/[\r\n]+/g, " ");
  const tagsStr = item.tags.join(",");
  if (format === "toon") {
    const clean = safeContent.replace(/\|/g, "/");
    return `${item.id}|${item.importance}|${tagsStr}|${clean}`;
  }
  return `[${item.importance}${tagsStr ? `|${tagsStr}` : ""}] ${safeContent}`;
}

export function recallMemory(
  input: MemoryRecallInputType,
  customDb?: Database.Database,
  options?: { clock?: Clock },
): MemoryRecallResult {
  const db = getDb(customDb);
  const clock = options?.clock ?? DEFAULT_CLOCK;
  purgeExpiredMemories(db, clock);

  type RawMemoryRow = {
    id: string;
    userId: string;
    content: string;
    tags: string;
    importance: number;
    tokens: number;
    createdAt: number;
  };

  let rows: RawMemoryRow[] = [];
  const ftsQuery = buildSafeFtsTerms(input.query);

  if (ftsQuery.length > 0) {
    try {
      rows = db
        .prepare(
          `
          SELECT
            m.id,
            m.user_id AS userId,
            m.content,
            m.tags,
            m.importance,
            m.tokens,
            m.created_at AS createdAt
          FROM memories m
          JOIN memories_fts f ON m.id = f.id
          WHERE m.user_id = ? AND f.user_id = ? AND memories_fts MATCH ?
          ORDER BY m.importance DESC, m.created_at DESC
          LIMIT 100
        `,
        )
        .all(input.userId, input.userId, ftsQuery) as RawMemoryRow[];
    } catch {
      rows = [];
    }
  }

  if (rows.length === 0) {
    rows = db
      .prepare(
        `
        SELECT
          id,
          user_id AS userId,
          content,
          tags,
          importance,
          tokens,
          created_at AS createdAt
        FROM memories
        WHERE user_id = ?
        ORDER BY importance DESC, created_at DESC
        LIMIT 100
      `,
      )
      .all(input.userId) as RawMemoryRow[];

    if (input.query.trim().length > 0) {
      const q = input.query.trim().toLowerCase();
      const filtered = rows.filter(
        (r) => r.content.toLowerCase().includes(q) || r.tags.toLowerCase().includes(q),
      );
      if (filtered.length > 0) {
        rows = filtered;
      }
    }
  }

  const parsed: MemoryItem[] = rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    content: r.content,
    tags: JSON.parse(r.tags) as string[],
    importance: r.importance,
    tokens: r.tokens,
    createdAt: r.createdAt,
  }));

  const header = input.format === "toon" ? "cols: id|imp|tags|content" : "";
  const lines: string[] = header ? [header] : [];
  const selected: MemoryItem[] = [];

  if (header && estimateTokens(header) > input.maxTokens) {
    return {
      userId: input.userId,
      format: input.format,
      count: 0,
      maxTokens: input.maxTokens,
      usedTokens: 0,
      output: "",
      items: [],
    };
  }

  for (const item of parsed) {
    const line = formatMemoryLine(item, input.format);
    const candidate = [...lines, line].join("\n");
    if (estimateTokens(candidate) <= input.maxTokens) {
      lines.push(line);
      selected.push(item);
    } else {
      break;
    }
  }

  const output = selected.length > 0 ? lines.join("\n") : "";
  const usedTokens = estimateTokens(output);

  return {
    userId: input.userId,
    format: input.format,
    count: selected.length,
    maxTokens: input.maxTokens,
    usedTokens,
    output,
    items: selected,
  };
}

export function saveCheckpoint(
  input: CheckpointSaveInputType,
  customDb?: Database.Database,
): CheckpointRecord {
  const db = getDb(customDb);
  const updatedAt = Date.now();

  db.prepare(
    `
    INSERT INTO checkpoints (session_id, goal, decisions, next_steps, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET
      goal = excluded.goal,
      decisions = excluded.decisions,
      next_steps = excluded.next_steps,
      updated_at = excluded.updated_at
  `,
  ).run(
    input.sessionId,
    input.goal,
    JSON.stringify(input.decisions),
    JSON.stringify(input.nextSteps),
    updatedAt,
  );

  return {
    sessionId: input.sessionId,
    goal: input.goal,
    decisions: input.decisions,
    nextSteps: input.nextSteps,
    updatedAt,
  };
}

export function getCheckpoint(
  sessionId: string,
  customDb?: Database.Database,
): CheckpointRecord | null {
  const db = getDb(customDb);
  const row = db
    .prepare(
      "SELECT session_id AS sessionId, goal, decisions, next_steps AS nextSteps, updated_at AS updatedAt FROM checkpoints WHERE session_id = ?",
    )
    .get(sessionId) as
    | {
        sessionId: string;
        goal: string;
        decisions: string;
        nextSteps: string;
        updatedAt: number;
      }
    | undefined;

  if (!row) return null;
  return {
    sessionId: row.sessionId,
    goal: row.goal,
    decisions: JSON.parse(row.decisions) as string[],
    nextSteps: JSON.parse(row.nextSteps) as string[],
    updatedAt: row.updatedAt,
  };
}
