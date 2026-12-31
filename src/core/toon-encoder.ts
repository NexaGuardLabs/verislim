function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function escapeToonScalar(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "string") {
    if (value === "") return '""';
    if (/[|\r\n]/.test(value) || /^\s|\s$/.test(value)) {
      return JSON.stringify(value);
    }
    return value;
  }
  return JSON.stringify(value);
}

function isUniformObjectArray(arr: unknown[]): arr is Record<string, unknown>[] {
  if (arr.length < 2) return false;
  const first = arr[0];
  if (!isPlainObject(first)) return false;
  const keys = Object.keys(first);
  if (keys.length === 0) return false;

  for (let i = 1; i < arr.length; i += 1) {
    const item = arr[i];
    if (!isPlainObject(item)) return false;
    const itemKeys = Object.keys(item);
    if (itemKeys.length !== keys.length) return false;
    for (let k = 0; k < keys.length; k += 1) {
      const expectedKey = keys[k];
      if (expectedKey === undefined || !Object.prototype.hasOwnProperty.call(item, expectedKey)) {
        return false;
      }
    }
  }
  return true;
}

function formatUniformTable(rows: Record<string, unknown>[], indent: string): string {
  const first = rows[0];
  if (!first) return "[]";
  const keys = Object.keys(first);
  const header = `${indent}cols: ${keys.join("|")}`;
  const body = rows.map((row) => {
    const cells = keys.map((k) => escapeToonScalar(row[k]));
    return `${indent}${cells.join("|")}`;
  });
  return [header, ...body].join("\n");
}

function encodeNode(value: unknown, depth: number): string {
  const indent = "  ".repeat(depth);

  if (value === null || typeof value !== "object") {
    return escapeToonScalar(value);
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    if (isUniformObjectArray(value)) {
      return formatUniformTable(value, indent);
    }
    const allPrimitives = value.every((v) => v === null || typeof v !== "object");
    if (allPrimitives) {
      return `[${value.map((v) => escapeToonScalar(v)).join(", ")}]`;
    }
    return value
      .map((item) => {
        if (isPlainObject(item) || Array.isArray(item)) {
          const encoded = encodeNode(item, depth + 1);
          if (encoded.includes("\n")) {
            return `${indent}-\n${encoded}`;
          }
          return `${indent}- ${encoded.trimStart()}`;
        }
        return `${indent}- ${escapeToonScalar(item)}`;
      })
      .join("\n");
  }

  const obj = value as Record<string, unknown>;
  const entries = Object.entries(obj);
  if (entries.length === 0) return "{}";

  return entries
    .map(([key, val]) => {
      if (val === null || typeof val !== "object") {
        return `${indent}${key}: ${escapeToonScalar(val)}`;
      }
      if (Array.isArray(val) && val.length === 0) {
        return `${indent}${key}: []`;
      }
      if (Array.isArray(val) && val.every((v) => v === null || typeof v !== "object")) {
        return `${indent}${key}: [${val.map((v) => escapeToonScalar(v)).join(", ")}]`;
      }
      const child = encodeNode(val, depth + 1);
      return `${indent}${key}:\n${child}`;
    })
    .join("\n");
}

/**
 * Lossless TOON-inspired encoder that converts uniform JSON arrays into
 * compact header+pipe tabular rows (`cols: a|b|c\n1|2|3`) and strips
 * redundant JSON quotes/whitespace on nested objects.
 */
export function encodeToon(data: unknown): string {
  return encodeNode(data, 0);
}
