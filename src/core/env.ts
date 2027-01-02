import type Database from "better-sqlite3";

export interface Clock {
  now(): number;
}

export class SystemClock implements Clock {
  now(): number {
    return Date.now();
  }
}

export interface PiiRedactor {
  redact(text: string): string;
}

export interface VeriSlimEnv {
  readonly clock?: Clock;
  readonly db?: Database.Database;
  readonly redactor?: PiiRedactor;
  readonly redactPii?: boolean;
}
