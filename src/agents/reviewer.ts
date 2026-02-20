import { Agent } from "@mariozechner/pi-agent-core";
import { getModel } from "@mariozechner/pi-ai";
import type {
  DesignSpec,
  GeneratedCode,
  ReviewResult,
  ReviewScore,
  ReviewFeedback,
  ReviewIssue,
} from "../shared/types";
import { REVIEW_CRITERIA } from "../shared/types";

// ============================================================
// Reviewer プロンプト
// ============================================================

function buildReviewerPrompt(code: GeneratedCode, spec: DesignSpec): string {
  return `あなたはフロントエンドコードレビューの専門家です。
生成されたReactコンポーネントをDesignSpecと照らし合わせて厳密にレビューしてください。

## DesignSpec（元のデザイン仕様）
\`\`\`json
${JSON.stringify(spec, null, 2)}
\`\`\`

## 生成されたコード
${code.files.map((f) => `### ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``).join("\n\n")}

## 評価基準

### スコアリング（各0-100）
- **fidelity** (重み ${REVIEW_CRITERIA.weights.fidelity}): デザインとの一致度
${REVIEW_CRITERIA.checks.fidelity.map((c) => `  - ${c}`).join("\n")}
- **codeQuality** (重み ${REVIEW_CRITERIA.weights.codeQuality}): コード品質
${REVIEW_CRITERIA.checks.codeQuality.map((c) => `  - ${c}`).join("\n")}
- **typesSafety** (重み ${REVIEW_CRITERIA.weights.typesSafety}): 型安全性
${REVIEW_CRITERIA.checks.typesSafety.map((c) => `  - ${c}`).join("\n")}
- **accessibility** (重み ${REVIEW_CRITERIA.weights.accessibility}): アクセシビリティ
${REVIEW_CRITERIA.checks.accessibility.map((c) => `  - ${c}`).join("\n")}

### pass/fail 判定
- overall >= ${REVIEW_CRITERIA.passThreshold.overall} かつ error severity の issue が ${REVIEW_CRITERIA.passThreshold.maxErrors} 件 → **pass**
- それ以外 → **fail**

### overall 計算
overall = fidelity * ${REVIEW_CRITERIA.weights.fidelity} + codeQuality * ${REVIEW_CRITERIA.weights.codeQuality} + typesSafety * ${REVIEW_CRITERIA.weights.typesSafety} + accessibility * ${REVIEW_CRITERIA.weights.accessibility}

## 出力形式（JSON のみ）

\`\`\`json
{
  "pass": true | false,
  "score": {
    "overall": 0-100,
    "fidelity": 0-100,
    "codeQuality": 0-100,
    "accessibility": 0-100,
    "typesSafety": 0-100
  },
  "feedback": {
    "summary": "レビュー全体の要約",
    "issues": [
      {
        "severity": "error" | "warning" | "info",
        "category": "fidelity" | "quality" | "a11y" | "types" | "build",
        "file": "対象ファイルパス",
        "description": "問題の説明",
        "suggestion": "修正案"
      }
    ],
    "suggestions": ["改善提案"]
  }
}
\`\`\``;
}

// ============================================================
// レビュー実行
// ============================================================

export async function reviewCode(params: {
  code: GeneratedCode;
  spec: DesignSpec;
}): Promise<ReviewResult> {
  const { code, spec } = params;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY が設定されていません");

  const model = getModel("anthropic", "claude-sonnet-4-5-20250929");
  const agent = new Agent({
    initialState: {
      systemPrompt: buildReviewerPrompt(code, spec),
      model,
      tools: [],
    },
    getApiKey: () => apiKey,
  });

  await agent.prompt("上記のコードをレビューし、ReviewResult JSON を出力してください。");

  // レスポンスからJSONを抽出
  const messages = agent.state.messages;
  const lastAssistant = messages.filter((m) => m.role === "assistant").pop();
  if (!lastAssistant) throw new Error("LLMからの応答がありません");

  const textContent = lastAssistant.content
    .filter((c): c is { type: "text"; text: string } => c.type === "text")
    .map((c) => c.text)
    .join("");

  const parsed = parseReviewResultJson(textContent);

  return {
    taskId: code.taskId,
    ...parsed,
  };
}

// ============================================================
// JSON パース
// ============================================================

function parseReviewResultJson(text: string): Omit<ReviewResult, "taskId"> {
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : text.trim();

  try {
    return JSON.parse(jsonStr);
  } catch {
    throw new Error(`ReviewResult JSON のパースに失敗:\n${jsonStr.slice(0, 200)}...`);
  }
}
