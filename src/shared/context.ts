import { readdir, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createPipelineContext, type PipelineContext } from "./state-machine";

const CONTEXT_DIR = join(import.meta.dir, "../../output");

async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

function contextPath(taskId: string): string {
  return join(CONTEXT_DIR, taskId, "pipeline.json");
}

// ============================================================
// CRUD 操作
// ============================================================

export async function createContext(taskId: string): Promise<PipelineContext> {
  const ctx = createPipelineContext(taskId);
  await saveContext(ctx);
  return ctx;
}

export async function saveContext(ctx: PipelineContext): Promise<void> {
  const filePath = contextPath(ctx.taskId);
  await ensureDir(join(CONTEXT_DIR, ctx.taskId));
  await Bun.write(filePath, JSON.stringify(ctx, null, 2));
}

export async function loadContext(taskId: string): Promise<PipelineContext | null> {
  const filePath = contextPath(taskId);
  const file = Bun.file(filePath);
  if (!(await file.exists())) return null;
  return file.json();
}

export async function listContexts(): Promise<string[]> {
  await ensureDir(CONTEXT_DIR);
  const entries = await readdir(CONTEXT_DIR, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
}
