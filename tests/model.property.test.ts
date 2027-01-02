import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createDatabase } from "../src/core/db.js";
import type { Clock } from "../src/core/env.js";
import { recallMemory, saveMemory } from "../src/core/memory-engine.js";

class FixedClock implements Clock {
  constructor(private current = 1_700_000_000_000) {}
  now(): number {
    return this.current;
  }
  advanceMs(ms: number): void {
    this.current += ms;
  }
}

const REPLAY_SEED = 20270102;
const userArb = fc.stringMatching(/^[a-zA-Z0-9_-]{3,20}$/);
const contentArb = fc
  .string({ minLength: 4, maxLength: 120 })
  .map((s) => s.trim())
  .filter((s) => s.length >= 4);

describe("VeriSlim Model-Based Property Tests (Seeded)", () => {
  it("enforces user isolation, TTL expiry via injected clock, deduplication, and token budgets", () => {
    fc.assert(
      fc.property(
        userArb,
        userArb,
        fc.array(contentArb, { minLength: 1, maxLength: 12 }),
        fc.integer({ min: 64, max: 600 }),
        fc.integer({ min: 60, max: 300 }),
        (userA, rawUserB, items, maxTokens, ttlSeconds) => {
          const userB = rawUserB === userA ? `${rawUserB}_other` : rawUserB;
          const db = createDatabase(":memory:");
          const clock = new FixedClock(1_700_000_000_000);

          // Deduplication check
          const first = saveMemory(
            { userId: userA, content: items[0] ?? "hello", tags: [], importance: 3, ttlSeconds },
            db,
            { clock },
          );
          const dup = saveMemory(
            { userId: userA, content: items[0] ?? "hello", tags: [], importance: 4, ttlSeconds },
            db,
            { clock },
          );
          expect(first.deduplicated).toBe(false);
          expect(dup.deduplicated).toBe(true);
          expect(dup.id).toBe(first.id);

          for (const content of items.slice(1)) {
            saveMemory({ userId: userA, content, tags: [], importance: 3, ttlSeconds }, db, {
              clock,
            });
          }
          saveMemory(
            { userId: userB, content: "USER_B_PRIVATE_FACT", tags: [], importance: 5 },
            db,
            { clock },
          );

          // Before expiry: budget & isolation
          const recalledA = recallMemory(
            { userId: userA, query: "", maxTokens, format: "toon" },
            db,
            { clock },
          );
          expect(recalledA.usedTokens).toBeLessThanOrEqual(maxTokens);
          expect(recalledA.output).not.toContain("USER_B_PRIVATE_FACT");

          // After expiry: userA's TTL memories are gone, userB's non-TTL memory remains
          clock.advanceMs((ttlSeconds + 1) * 1000);
          const expiredA = recallMemory(
            { userId: userA, query: "", maxTokens, format: "compact" },
            db,
            { clock },
          );
          expect(expiredA.count).toBe(0);

          const stillB = recallMemory(
            { userId: userB, query: "", maxTokens, format: "compact" },
            db,
            { clock },
          );
          expect(stillB.count).toBe(1);
          db.close();
        },
      ),
      { seed: REPLAY_SEED, numRuns: 100 },
    );
  });
});
