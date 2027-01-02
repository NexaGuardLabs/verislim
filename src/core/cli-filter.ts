import { estimateTokens } from "./token-meter.js";

export interface CliFilterResult {
  command: string;
  slimOutput: string;
  rawTokens: number;
  slimTokens: number;
  savedTokens: number;
  rawLines: number;
  slimLines: number;
  truncated: boolean;
  omittedMatches: number;
}

export interface CliFilterOptions {
  maxLines?: number;
  maxChars?: number;
  contextLines?: number;
}

const ERROR_WARN_REGEX = /\b(error|err|fail|failed|failure|warn|warning|fatal|exception|panic)\b/i;

// Matches CSI, OSC, and simple 2-byte ESC ANSI sequences
const ANSI_REGEX =
  // eslint-disable-next-line no-control-regex
  /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;

const NODE_MODULES_FRAME_REGEX = /^\s*at\s+.*node_modules[\\/].*$/;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_REGEX, "");
}

function resolveCarriageReturns(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n");
  return normalized
    .split("\n")
    .map((line) => {
      if (!line.includes("\r")) return line;
      const segments = line.split("\r").filter((s) => s.length > 0);
      return segments.length > 0 ? (segments[segments.length - 1] ?? "") : "";
    })
    .join("\n");
}

function collapseNodeModulesFrames(lines: string[]): string[] {
  const out: string[] = [];
  let omitted = 0;

  const flushOmitted = () => {
    if (omitted >= 2) {
      out.push(`    ... [${omitted} node_modules frames omitted]`);
    } else if (omitted === 1) {
      // Single frame is kept if it was only 1
      out.push("    ... [node_modules frame]");
    }
    omitted = 0;
  };

  for (const line of lines) {
    if (NODE_MODULES_FRAME_REGEX.test(line)) {
      omitted += 1;
    } else {
      if (omitted > 0) flushOmitted();
      out.push(line);
    }
  }
  if (omitted > 0) flushOmitted();
  return out;
}

function collapseConsecutiveDuplicates(lines: string[]): string[] {
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const current = lines[i] ?? "";
    let count = 1;
    while (i + count < lines.length && lines[i + count] === current) {
      count += 1;
    }

    if (count > 1) {
      const marker = `${current} [x${count} repeated]`;
      const rawBlockLen = current.length * count + (count - 1);
      // Only collapse if it actually saves characters
      if (marker.length < rawBlockLen) {
        out.push(marker);
      } else {
        for (let k = 0; k < count; k += 1) {
          out.push(current);
        }
      }
    } else {
      out.push(current);
    }
    i += count;
  }

  return out;
}

function truncateMiddle(
  lines: string[],
  maxLines: number,
  contextLines = 1,
): { lines: string[]; omittedMatches: number; truncated: boolean } {
  if (lines.length <= maxLines) {
    return { lines, omittedMatches: 0, truncated: false };
  }
  if (maxLines <= 1) {
    const omittedMatches = lines.slice(0, -1).filter((l) => ERROR_WARN_REGEX.test(l)).length;
    return { lines: lines.slice(-1), omittedMatches, truncated: true };
  }
  if (maxLines === 2) {
    const omittedMatches = lines.slice(1, -1).filter((l) => ERROR_WARN_REGEX.test(l)).length;
    return {
      lines: [lines[0] ?? "", lines[lines.length - 1] ?? ""],
      omittedMatches,
      truncated: true,
    };
  }

  const headCount = Math.max(1, Math.floor(maxLines * 0.35));
  const tailCount = Math.max(1, Math.floor(maxLines * 0.25));
  const midStart = headCount;
  const midEnd = lines.length - tailCount;

  if (midEnd <= midStart) {
    return { lines, omittedMatches: 0, truncated: false };
  }

  // Reserve up to 3 lines for omission markers (before, between, and after kept windows).
  const middleBudget = Math.max(0, maxLines - headCount - tailCount - 3);
  const matchIndices: number[] = [];
  for (let i = midStart; i < midEnd; i += 1) {
    if (ERROR_WARN_REGEX.test(lines[i] ?? "")) {
      matchIndices.push(i);
    }
  }

  const keptSet = new Set<number>();
  let includedMatches = 0;

  for (const idx of matchIndices) {
    const winStart = Math.max(midStart, idx - contextLines);
    const winEnd = Math.min(midEnd - 1, idx + contextLines);
    let newLinesNeeded = 0;
    for (let j = winStart; j <= winEnd; j += 1) {
      if (!keptSet.has(j)) newLinesNeeded += 1;
    }
    if (keptSet.size + newLinesNeeded <= middleBudget) {
      for (let j = winStart; j <= winEnd; j += 1) {
        keptSet.add(j);
      }
      includedMatches += 1;
    } else if (keptSet.size + 1 <= middleBudget && !keptSet.has(idx)) {
      // If context doesn't fit, try keeping just the matching line itself.
      keptSet.add(idx);
      includedMatches += 1;
    }
  }

  const omittedMatches = matchIndices.length - includedMatches;
  const keptSorted = Array.from(keptSet).sort((a, b) => a - b);

  const out: string[] = [...lines.slice(0, headCount)];
  if (keptSorted.length === 0) {
    const omittedCount = midEnd - midStart;
    const matchNote = omittedMatches > 0 ? `; ${omittedMatches} error/warn matches omitted` : "";
    out.push(`... [${omittedCount} lines omitted${matchNote}] ...`);
  } else {
    let cursor = midStart;
    for (const idx of keptSorted) {
      if (idx > cursor) {
        const gap = idx - cursor;
        out.push(`... [${gap} lines omitted] ...`);
      }
      out.push(lines[idx] ?? "");
      cursor = idx + 1;
    }
    if (cursor < midEnd) {
      const gap = midEnd - cursor;
      const matchNote = omittedMatches > 0 ? `; ${omittedMatches} error/warn matches omitted` : "";
      out.push(`... [${gap} lines omitted${matchNote}] ...`);
    }
  }
  out.push(...lines.slice(midEnd));

  // Guarantee total lines never exceed maxLines even if multiple disjoint gaps occurred.
  while (out.length > maxLines) {
    const firstMarkerIdx = out.findIndex((l) => l.startsWith("... [") && l.endsWith("] ..."));
    if (firstMarkerIdx >= 0 && out.length > maxLines) {
      // Remove the last non-marker line before tail if needed, or merge adjacent markers
      const nonErrorMidIdx = out.findIndex(
        (l, idx) =>
          idx >= headCount &&
          idx < out.length - tailCount &&
          !l.startsWith("... [") &&
          !ERROR_WARN_REGEX.test(l),
      );
      if (nonErrorMidIdx >= 0) {
        out.splice(nonErrorMidIdx, 1);
      } else {
        out.splice(headCount, 1);
      }
    } else {
      out.splice(headCount, 1);
    }
  }

  return { lines: out, omittedMatches, truncated: true };
}

export function filterCliOutput(
  command: string,
  rawOutput: string,
  maxLinesOrOptions: number | CliFilterOptions = 40,
): CliFilterResult {
  const opts: CliFilterOptions =
    typeof maxLinesOrOptions === "number" ? { maxLines: maxLinesOrOptions } : maxLinesOrOptions;
  const maxLines = opts.maxLines ?? 40;
  const maxChars = opts.maxChars ?? 16_000;
  const contextLines = opts.contextLines ?? 1;

  const rawTokens = estimateTokens(rawOutput);
  const rawLinesList = rawOutput.split(/\r?\n/);

  const ansiClean = stripAnsi(rawOutput);
  const crClean = resolveCarriageReturns(ansiClean);
  let lines = crClean.split("\n");

  // Trim trailing empty lines
  while (lines.length > 1 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  lines = collapseNodeModulesFrames(lines);
  lines = collapseConsecutiveDuplicates(lines);
  const truncRes = truncateMiddle(lines, maxLines, contextLines);
  lines = truncRes.lines;
  let truncated = truncRes.truncated;

  let slimOutput = lines.join("\n");
  if (slimOutput.length > maxChars) {
    const half = Math.max(200, Math.floor((maxChars - 64) / 2));
    slimOutput = `${slimOutput.slice(0, half)}\n... [truncated to ${maxChars} chars] ...\n${slimOutput.slice(-half)}`;
    truncated = true;
  }

  let slimTokens = estimateTokens(slimOutput);

  // Hard invariant: filtered output never exceeds raw token count
  if (slimTokens > rawTokens) {
    if (estimateTokens(ansiClean) <= rawTokens) {
      slimOutput = ansiClean;
      slimTokens = estimateTokens(ansiClean);
    } else {
      slimOutput = rawOutput;
      slimTokens = rawTokens;
    }
  }

  const slimLines = slimOutput.length === 0 ? 0 : slimOutput.split("\n").length;

  return {
    command,
    slimOutput,
    rawTokens,
    slimTokens,
    savedTokens: Math.max(0, rawTokens - slimTokens),
    rawLines: rawLinesList.length,
    slimLines,
    truncated,
    omittedMatches: truncRes.omittedMatches,
  };
}
