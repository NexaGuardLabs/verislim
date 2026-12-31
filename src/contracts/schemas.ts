import { z } from "zod";

export const CompressCliInput = z.object({
  command: z.string().trim().min(1, "command must not be empty").max(1000),
  rawOutput: z.string(),
  maxLines: z.number().int().min(5).max(500).default(40),
});
export type CompressCliInputType = z.infer<typeof CompressCliInput>;

export const SandboxStoreInput = z.object({
  source: z.string().trim().min(1, "source must not be empty").max(200),
  rawText: z.string().min(1, "rawText must not be empty"),
  summaryLines: z.number().int().min(1).max(100).default(8),
  ttlSeconds: z.number().int().min(60).max(2_592_000).default(86400),
});
export type SandboxStoreInputType = z.infer<typeof SandboxStoreInput>;

export const SandboxQueryInput = z.object({
  handleId: z.string().trim().min(1, "handleId is required"),
  keyword: z.string().trim().min(1, "keyword is required").max(200),
  limit: z.number().int().min(1).max(100).default(10),
});
export type SandboxQueryInputType = z.infer<typeof SandboxQueryInput>;

export const ToonEncodeInput = z.object({
  data: z.unknown().refine((val) => val !== undefined, {
    message: "data must be defined",
  }),
});
export type ToonEncodeInputType = z.infer<typeof ToonEncodeInput>;

export const MemorySaveInput = z.object({
  userId: z
    .string()
    .trim()
    .min(1, "userId is required")
    .max(128)
    .regex(/^[a-zA-Z0-9_.:-]+$/, "userId contains invalid characters"),
  content: z.string().trim().min(1, "content must not be empty").max(20_000),
  tags: z.array(z.string().trim().min(1).max(64)).max(20).default([]),
  importance: z.number().int().min(1).max(5).default(3),
  ttlSeconds: z.number().int().min(60).max(31_536_000).optional(),
});
export type MemorySaveInputType = z.infer<typeof MemorySaveInput>;

export const MemoryRecallInput = z.object({
  userId: z
    .string()
    .trim()
    .min(1, "userId is required")
    .max(128)
    .regex(/^[a-zA-Z0-9_.:-]+$/, "userId contains invalid characters"),
  query: z.string().trim().max(500).default(""),
  maxTokens: z.number().int().min(32).max(16_000).default(800),
  format: z.enum(["toon", "compact"]).default("toon"),
});
export type MemoryRecallInputType = z.infer<typeof MemoryRecallInput>;

export const CheckpointSaveInput = z.object({
  sessionId: z.string().trim().min(1, "sessionId is required").max(128),
  goal: z.string().trim().min(1, "goal is required").max(2000),
  decisions: z.array(z.string().trim().min(1)).max(50).default([]),
  nextSteps: z.array(z.string().trim().min(1)).max(50).default([]),
});
export type CheckpointSaveInputType = z.infer<typeof CheckpointSaveInput>;
