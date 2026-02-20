import type { DesignSpec, GeneratedCode, ReviewResult } from "./types";

// ============================================================
// パイプライン状態定義
// ============================================================

export type PipelineState =
  | "pending"
  | "analyzing_design"
  | "spec_ready"
  | "generating_code"
  | "code_ready"
  | "reviewing"
  | "review_passed"
  | "review_failed"
  | "escalated"
  | "completed"
  | "failed"
  | "cancelled";

export interface StateTransition {
  from: PipelineState;
  to: PipelineState;
  timestamp: string;
  reason?: string;
}

export interface PipelineContext {
  taskId: string;
  state: PipelineState;
  spec?: DesignSpec;
  code?: GeneratedCode;
  reviewResult?: ReviewResult;
  iteration: number;
  maxIterations: number;
  history: StateTransition[];
  createdAt: string;
  updatedAt: string;
}

// ============================================================
// 有効な遷移の定義
// ============================================================

const validTransitions: Record<PipelineState, PipelineState[]> = {
  pending: ["analyzing_design", "cancelled"],
  analyzing_design: ["spec_ready", "failed"],
  spec_ready: ["generating_code"],
  generating_code: ["code_ready", "failed"],
  code_ready: ["reviewing"],
  reviewing: ["review_passed", "review_failed", "failed"],
  review_passed: ["completed"],
  review_failed: ["generating_code", "escalated"],
  escalated: ["generating_code", "completed", "cancelled"],
  completed: [],
  failed: ["pending"],
  cancelled: [],
};

// ============================================================
// 状態マシン操作
// ============================================================

export function createPipelineContext(taskId: string): PipelineContext {
  const now = new Date().toISOString();
  return {
    taskId,
    state: "pending",
    iteration: 0,
    maxIterations: 3,
    history: [],
    createdAt: now,
    updatedAt: now,
  };
}

export class InvalidTransitionError extends Error {
  constructor(from: PipelineState, to: PipelineState) {
    super(`無効な状態遷移: ${from} → ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export function transition(
  ctx: PipelineContext,
  to: PipelineState,
  reason?: string,
): PipelineContext {
  const allowed = validTransitions[ctx.state];
  if (!allowed.includes(to)) {
    throw new InvalidTransitionError(ctx.state, to);
  }

  // review_failed → generating_code のとき iteration チェック
  if (ctx.state === "review_failed" && to === "generating_code") {
    if (ctx.iteration >= ctx.maxIterations) {
      throw new InvalidTransitionError(ctx.state, to);
    }
  }

  const now = new Date().toISOString();
  const entry: StateTransition = {
    from: ctx.state,
    to,
    timestamp: now,
    reason,
  };

  return {
    ...ctx,
    state: to,
    iteration:
      ctx.state === "review_failed" && to === "generating_code"
        ? ctx.iteration + 1
        : ctx.iteration,
    history: [...ctx.history, entry],
    updatedAt: now,
  };
}

export function shouldEscalate(ctx: PipelineContext): boolean {
  return ctx.state === "review_failed" && ctx.iteration >= ctx.maxIterations;
}

export function getValidTransitions(state: PipelineState): PipelineState[] {
  return validTransitions[state];
}
