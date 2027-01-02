import { describe, expect, it } from "vitest";
import { decodeToonTable, encodeToon } from "../src/core/toon-encoder.js";

describe("TOON lossless table round-trip", () => {
  it("distinguishes 'true'/true, 'false'/false, '1'/1, and 'null'/null", () => {
    const input = [
      { flag: true, strFlag: "true", count: 1, strCount: "1", missing: null, strMissing: "null" },
      { flag: false, strFlag: "false", count: -3.5, strCount: "-3.5", missing: null, strMissing: "" },
    ];

    const encoded = encodeToon(input);
    expect(encoded).toContain('true|"true"|1|"1"|null|"null"');
    expect(encoded).toContain('false|"false"|-3.5|"-3.5"|null|""');

    const decoded = decodeToonTable(encoded);
    expect(decoded).toEqual(input);
    expect(typeof decoded[0]?.flag).toBe("boolean");
    expect(typeof decoded[0]?.strFlag).toBe("string");
    expect(typeof decoded[0]?.count).toBe("number");
    expect(typeof decoded[0]?.strCount).toBe("string");
    expect(decoded[0]?.missing).toBeNull();
    expect(decoded[0]?.strMissing).toBe("null");
  });

  it("round-trips pipes, newlines, quotes, and leading/trailing whitespace in table cells", () => {
    const input = [
      { a: "hello|world", b: "line1\nline2", c: ' "quoted" ' },
      { a: "plain", b: " padded ", c: 'say "hi"' },
    ];

    const encoded = encodeToon(input);
    const decoded = decodeToonTable(encoded);
    expect(decoded).toEqual(input);
  });
});
