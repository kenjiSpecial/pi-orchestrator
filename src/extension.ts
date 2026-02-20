import { Type } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { analyzeDesign } from "./agents/design-analyzer";
import { generateCode } from "./agents/coder";
import { reviewCode } from "./agents/reviewer";
import { parseUserInput } from "./agents/feedback-handler";
import { runPipeline } from "./orchestrator";
import { randomUUID } from "node:crypto";

export default function (pi: ExtensionAPI) {
  // --- analyze_design ツール ---
  pi.registerTool({
    name: "analyze_design",
    label: "Design Analyzer",
    description:
      "Figma URLまたはスクリーンショットからデザイン仕様（DesignSpec）を抽出します。コンポーネント構造、デザイントークン、レイアウト情報を含む構造化JSONを返します。",
    parameters: Type.Object({
      figma_url: Type.Optional(
        Type.String({ description: "Figma ファイルURL（design/file形式）" }),
      ),
      screenshot_path: Type.Optional(
        Type.String({ description: "スクリーンショット画像の絶対パス" }),
      ),
    }),
    async execute(_toolCallId, params, _signal, onUpdate, _ctx) {
      onUpdate?.({
        content: [{ type: "text", text: "デザイン解析中..." }],
        details: {},
      });

      const spec = await analyzeDesign(params);

      return {
        content: [
          { type: "text", text: JSON.stringify(spec, null, 2) },
        ],
        details: { componentCount: spec.components.length },
      };
    },
  });

  // --- generate_code ツール ---
  pi.registerTool({
    name: "generate_code",
    label: "Code Generator",
    description:
      "DesignSpec JSONからReact + TypeScriptコンポーネントを生成します。レビューフィードバックを含めることで修正版を生成できます。",
    parameters: Type.Object({
      spec_json: Type.String({
        description: "DesignSpec JSON文字列",
      }),
      feedback_json: Type.Optional(
        Type.String({
          description: "ReviewFeedback JSON文字列（修正時）",
        }),
      ),
      iteration: Type.Optional(
        Type.Number({
          description: "生成イテレーション番号（1-indexed）。デフォルト: 1",
        }),
      ),
      task_id: Type.Optional(
        Type.String({ description: "タスクID。デフォルト: 自動生成" }),
      ),
    }),
    async execute(_toolCallId, params, _signal, onUpdate, _ctx) {
      const spec = JSON.parse(params.spec_json);
      const feedback = params.feedback_json
        ? JSON.parse(params.feedback_json)
        : undefined;
      const iteration = params.iteration ?? 1;
      const taskId = params.task_id ?? randomUUID();

      onUpdate?.({
        content: [
          {
            type: "text",
            text: `コード生成中 (iteration: ${iteration})...`,
          },
        ],
        details: {},
      });

      const code = await generateCode({ spec, feedback, iteration, taskId });

      return {
        content: [
          { type: "text", text: JSON.stringify(code, null, 2) },
        ],
        details: { fileCount: code.files.length, buildable: code.buildable },
      };
    },
  });

  // --- review_code ツール ---
  pi.registerTool({
    name: "review_code",
    label: "Code Reviewer",
    description:
      "生成されたコードをDesignSpecと照らし合わせてレビューします。スコアリングとpass/fail判定を返します。",
    parameters: Type.Object({
      code_json: Type.String({
        description: "GeneratedCode JSON文字列",
      }),
      spec_json: Type.String({
        description: "DesignSpec JSON文字列",
      }),
    }),
    async execute(_toolCallId, params, _signal, onUpdate, _ctx) {
      const code = JSON.parse(params.code_json);
      const spec = JSON.parse(params.spec_json);

      onUpdate?.({
        content: [{ type: "text", text: "コードレビュー中..." }],
        details: {},
      });

      const result = await reviewCode({ code, spec });

      return {
        content: [
          { type: "text", text: JSON.stringify(result, null, 2) },
        ],
        details: {
          pass: result.pass,
          overall: result.score.overall,
          issueCount: result.feedback.issues.length,
        },
      };
    },
  });

  // --- parse_feedback ツール ---
  pi.registerTool({
    name: "parse_feedback",
    label: "Feedback Parser",
    description:
      "ユーザーの自然言語入力をTaskRequest構造に変換します。Figma URL、修正指示、承認・キャンセル等を判定します。",
    parameters: Type.Object({
      input: Type.String({
        description: "ユーザーの入力テキスト",
      }),
    }),
    async execute(_toolCallId, params, _signal, onUpdate, _ctx) {
      onUpdate?.({
        content: [{ type: "text", text: "入力を解析中..." }],
        details: {},
      });

      const request = await parseUserInput(params.input);

      return {
        content: [
          { type: "text", text: JSON.stringify(request, null, 2) },
        ],
        details: { type: request.type, action: request.structured.action },
      };
    },
  });

  // --- run_pipeline ツール ---
  pi.registerTool({
    name: "run_pipeline",
    label: "Pipeline Runner",
    description:
      "デザイン解析→コード生成→レビューの全パイプラインを実行します。レビュー不合格時は最大3回まで自動リトライします。",
    parameters: Type.Object({
      figma_url: Type.Optional(
        Type.String({ description: "Figma ファイルURL" }),
      ),
      screenshot_path: Type.Optional(
        Type.String({ description: "スクリーンショット画像パス" }),
      ),
      task_id: Type.Optional(
        Type.String({ description: "タスクID。デフォルト: 自動生成" }),
      ),
    }),
    async execute(_toolCallId, params, _signal, onUpdate, _ctx) {
      const taskId = params.task_id ?? randomUUID();

      const ctx = await runPipeline({
        taskId,
        figmaUrl: params.figma_url,
        screenshotPath: params.screenshot_path,
        onProgress: (message) => {
          onUpdate?.({
            content: [{ type: "text", text: message }],
            details: {},
          });
        },
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                taskId: ctx.taskId,
                state: ctx.state,
                iteration: ctx.iteration,
                reviewScore: ctx.reviewResult?.score,
                componentCount: ctx.spec?.components.length,
                fileCount: ctx.code?.files.length,
              },
              null,
              2,
            ),
          },
        ],
        details: { state: ctx.state, iteration: ctx.iteration },
      };
    },
  });
}
