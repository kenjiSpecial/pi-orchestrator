import { join } from "node:path";
import { analyzeDesign } from "./agents/design-analyzer";
import { generateCode, writeGeneratedFiles } from "./agents/coder";
import { reviewCode } from "./agents/reviewer";
import { createContext, saveContext, loadContext } from "./shared/context";
import {
  transition,
  shouldEscalate,
  type PipelineContext,
} from "./shared/state-machine";
import type { DesignSpec, GeneratedCode, ReviewResult } from "./shared/types";

// ============================================================
// 進捗コールバック
// ============================================================

export type ProgressCallback = (message: string, ctx: PipelineContext) => void;

// ============================================================
// パイプライン実行
// ============================================================

export async function runPipeline(params: {
  taskId: string;
  figmaUrl?: string;
  screenshotPath?: string;
  onProgress?: ProgressCallback;
}): Promise<PipelineContext> {
  const { taskId, figmaUrl, screenshotPath, onProgress } = params;
  const outputDir = join(import.meta.dir, "../output", taskId);

  let ctx = await createContext(taskId);
  const log = (msg: string) => onProgress?.(msg, ctx);

  try {
    // Step 1: Design Analysis
    log("デザイン解析を開始します...");
    ctx = transition(ctx, "analyzing_design");
    await saveContext(ctx);

    const spec = await analyzeDesign({
      figma_url: figmaUrl,
      screenshot_path: screenshotPath,
    });

    ctx = { ...ctx, spec };
    ctx = transition(ctx, "spec_ready");
    await saveContext(ctx);
    log(`デザイン解析完了: ${spec.components.length} コンポーネント検出`);

    // Step 2-4: Generate → Review ループ
    while (ctx.state !== "completed" && ctx.state !== "escalated" && ctx.state !== "failed") {
      // Generate Code
      log(`コード生成を開始します (iteration: ${ctx.iteration + 1})...`);
      ctx = transition(ctx, "generating_code");
      await saveContext(ctx);

      const code = await generateCode({
        spec: ctx.spec!,
        feedback: ctx.reviewResult?.feedback,
        iteration: ctx.iteration + 1,
        taskId,
      });

      ctx = { ...ctx, code };
      ctx = transition(ctx, "code_ready");
      await saveContext(ctx);

      // ファイルを出力
      await writeGeneratedFiles(code, outputDir);
      log(`コード生成完了: ${code.files.length} ファイル`);

      // Review
      log("コードレビューを開始します...");
      ctx = transition(ctx, "reviewing");
      await saveContext(ctx);

      const reviewResult = await reviewCode({
        code,
        spec: ctx.spec!,
      });

      ctx = { ...ctx, reviewResult };

      if (reviewResult.pass) {
        ctx = transition(ctx, "review_passed");
        await saveContext(ctx);
        log(`レビュー通過! スコア: ${reviewResult.score.overall}/100`);

        ctx = transition(ctx, "completed");
        await saveContext(ctx);
        log("パイプライン完了!");
      } else {
        ctx = transition(ctx, "review_failed");
        await saveContext(ctx);
        log(
          `レビュー不合格 (スコア: ${reviewResult.score.overall}/100) - ${reviewResult.feedback.issues.length} 件の指摘`,
        );

        if (shouldEscalate(ctx)) {
          ctx = transition(ctx, "escalated");
          await saveContext(ctx);
          log("最大イテレーション回数に到達。人間の判断が必要です。");
        }
      }
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    try {
      ctx = transition(ctx, "failed", errorMessage);
      await saveContext(ctx);
    } catch {
      // 既に failed 状態の場合は無視
    }
    log(`エラー: ${errorMessage}`);
  }

  return ctx;
}
