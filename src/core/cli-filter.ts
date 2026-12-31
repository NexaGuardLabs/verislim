import { estimateTokens } from "./token-meter.js";

export interface CliFilterResult {
  command: string;
  slimOutput: string;
  rawTokens: number;
  slimTokens: number;
  savedTokens: number;
  rawLines: number;
  slimLines: number;
}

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

function truncateMiddle(lines: string[], maxLines: number): string[] {
  if (lines.length <= maxLines) return lines;
  if (maxLines <= 1) {
    return lines.slice(-1);
  }
  if (maxLines === 2) {
    return [lines[0] ?? "", lines[lines.length - 1] ?? ""];
  }

  const available = maxLines - 1; // reserve 1 line for omission marker
  const headCount = Math.max(1, Math.ceil(available * 0.55));
  const tailCount = Math.max(1, available - headCount);
  const omittedCount = lines.length - headCount - tailCount;

  if (omittedCount <= 0) return lines;

  return [
    ...lines.slice(0, headCount),
    `... [${omittedCount} lines omitted] ...`,
    ...lines.slice(lines.length - tailCount),
  ];
}

export function filterCliOutput(
  command: string,
  rawOutput: string,
  maxLines = 40,
): CliFilterResult {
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
  lines = truncateMiddle(lines, maxLines);

  let slimOutput = lines.join("\n");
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
  };
}
