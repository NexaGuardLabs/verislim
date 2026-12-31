import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { filterCliOutput } from "../src/core/cli-filter.js";
import { createDatabase } from "../src/core/db.js";
import { recallMemory, saveMemory } from "../src/core/memory-engine.js";
import { estimateTokens } from "../src/core/token-meter.js";

describe("VeriSlim Core Property Tests", () => {
  it("Property 1: cli-filter output token count is ALWAYS <= raw input token count", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 2000 }),
        fc.integer({ min: 5, max: 100 }),
        (rawOutput, maxLines) => {
          const result = filterCliOutput("test-cmd", rawOutput, maxLines);
          expect(result.slimTokens).toBeLessThanOrEqual(result.rawTokens);
          expect(estimateTokens(result.slimOutput)).toBeLessThanOrEqual(estimateTokens(rawOutput));
        },
      ),
      { numRuns: 100 },
    );
  });

  it("Property 2: memory-engine.recall NEVER exceeds maxTokens", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 5, maxLength: 200 }), { minLength: 1, maxLength: 15 }),
        fc.integer({ min: 32, max: 400 }),
        fc.constantFrom<"toon" | "compact">("toon", "compact"),
        (contents, maxTokens, format) => {
          const db = createDatabase(":memory:");
          for (let i = 0; i < contents.length; i += 1) {
            const text = contents[i] ?? "item";
            saveMemory(
              {
                userId: "prop_user",
                content: text,
                tags: ["prop"],
                importance: (i % 5) + 1,
              },
              db,
            );
          }

          const recalled = recallMemory(
            {
              userId: "prop_user",
              query: "",
              maxTokens,
              format,
            },
            db,
          );

          expect(recalled.usedTokens).toBeLessThanOrEqual(maxTokens);
          expect(estimateTokens(recalled.output)).toBeLessThanOrEqual(maxTokens);
          db.close();
        },
      ),
      { numRuns: 100 },
    );
  });

  it("Property 3: strict userId isolation across random users", () => {
    const userIdArb = fc.stringMatching(/^[a-zA-Z0-9_-]{3,16}$/);

    fc.assert(
      fc.property(
        userIdArb,
        userIdArb,
        fc.string({ minLength: 5, maxLength: 80 }),
        fc.string({ minLength: 5, maxLength: 80 }),
        (userA, userB, secretA, secretB) => {
          fc.pre(userA !== userB);
          const db = createDatabase(":memory:");

          saveMemory(
            {
              userId: userA,
              content: `A_ONLY_${secretA}`,
              tags: ["privateA"],
              importance: 5,
            },
            db,
          );
          saveMemory(
            {
              userId: userB,
              content: `B_ONLY_${secretB}`,
              tags: ["privateB"],
              importance: 5,
            },
            db,
          );

          const recallA = recallMemory(
            { userId: userA, query: "", maxTokens: 2000, format: "compact" },
            db,
          );
          const recallB = recallMemory(
            { userId: userB, query: "", maxTokens: 2000, format: "compact" },
            db,
          );

          expect(recallA.items.every((item) => item.userId === userA)).toBe(true);
          expect(recallB.items.every((item) => item.userId === userB)).toBe(true);
          expect(recallA.output).not.toContain("B_ONLY_");
          expect(recallB.output).not.toContain("A_ONLY_");
          db.close();
        },
      ),
      { numRuns: 100 },
    );
  });
});
