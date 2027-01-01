import { describe, expect, it } from "vitest";
import { resolveBindHost } from "../src/api/server.js";

describe("bind host", () => {
  it("defaults to loopback", () => {
    expect(resolveBindHost({})).toBe("127.0.0.1");
  });

  it("refuses a public host without an API key", () => {
    expect(() => resolveBindHost({ HOST: "0.0.0.0" })).toThrow(/VERISLIM_API_KEY/);
    expect(() => resolveBindHost({ HOST: "0.0.0.0", VERISLIM_API_KEY: "  " })).toThrow();
  });

  it("allows a public host with an API key", () => {
    expect(resolveBindHost({ HOST: "0.0.0.0", VERISLIM_API_KEY: "k" })).toBe("0.0.0.0");
  });
});
