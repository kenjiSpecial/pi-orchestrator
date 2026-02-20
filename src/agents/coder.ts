import { Agent } from "@mariozechner/pi-agent-core";
import { getModel } from "@mariozechner/pi-ai";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DesignSpec, GeneratedCode, GeneratedFile, ReviewFeedback } from "../shared/types";

// ============================================================
// Coder プロンプト
// ============================================================

function buildCoderPrompt(spec: DesignSpec, feedback?: ReviewFeedback): string {
  let prompt = `あなたはReact + TypeScriptのフロントエンドエンジニアです。
以下のDesignSpecに基づいて、Reactコンポーネントを生成してください。

## DesignSpec
\`\`\`json
${JSON.stringify(spec, null, 2)}
\`\`\`

## コード生成ルール

### 技術スタック
- React 18+ (関数コンポーネント + hooks)
- TypeScript strict
- CSS Modules (.module.css)

### ファイル構成
- 各コンポーネントを独立したファイルに分割
- 相対パスは \`src/components/\` からの構成
- 例: \`src/components/LoginForm.tsx\`, \`src/components/LoginForm.module.css\`

### コード品質
- props には必ず型定義を付ける（interface で定義）
- \`any\` の使用禁止
- セマンティックHTML要素を使用（div の乱用禁止）
- ARIA ラベルを適切に付与
- キーボードナビゲーション対応

### デザイントークンの適用
- DesignSpec の designTokens を CSS カスタムプロパティ（CSS Variables）として定義
- 色・フォント・スペーシングは直接値ではなく変数を参照

## 出力形式

以下のJSON形式で出力してください（JSONのみ、説明文不要）：

\`\`\`json
{
  "files": [
    {
      "path": "src/components/ComponentName.tsx",
      "content": "コンポーネントのソースコード",
      "language": "tsx"
    },
    {
      "path": "src/components/ComponentName.module.css",
      "content": "CSSモジュールのソースコード",
      "language": "css"
    }
  ],
  "buildable": true
}
\`\`\``;

  if (feedback) {
    prompt += `\n\n## 前回のレビューフィードバック

以下のフィードバックに基づいて修正してください：

### サマリー
${feedback.summary}

### Issues
${feedback.issues.map((i) => `- [${i.severity}] (${i.category}) ${i.file}: ${i.description}${i.suggestion ? ` → ${i.suggestion}` : ""}`).join("\n")}

### Suggestions
${feedback.suggestions.map((s) => `- ${s}`).join("\n")}

フィードバックで指摘された問題をすべて修正してください。`;
  }

  return prompt;
}

// ============================================================
// コード生成実行
// ============================================================

export async function generateCode(params: {
  spec: DesignSpec;
  feedback?: ReviewFeedback;
  iteration: number;
  taskId: string;
}): Promise<GeneratedCode> {
  const { spec, feedback, iteration, taskId } = params;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY が設定されていません");

  const model = getModel("anthropic", "claude-sonnet-4-5-20250929");
  const agent = new Agent({
    initialState: {
      systemPrompt: buildCoderPrompt(spec, feedback),
      model,
      tools: [],
    },
    getApiKey: () => apiKey,
  });

  await agent.prompt("DesignSpecに基づいてReactコンポーネントを生成してください。JSON形式で出力してください。");

  // レスポンスからJSONを抽出
  const messages = agent.state.messages;
  const lastAssistant = messages.filter((m) => m.role === "assistant").pop();
  if (!lastAssistant) throw new Error("LLMからの応答がありません");

  const textContent = lastAssistant.content
    .filter((c): c is { type: "text"; text: string } => c.type === "text")
    .map((c) => c.text)
    .join("");

  const parsed = parseGeneratedCodeJson(textContent);

  return {
    taskId,
    specId: spec.id,
    files: parsed.files,
    buildable: parsed.buildable ?? true,
    iteration,
    previousFeedback: feedback,
  };
}

// ============================================================
// ファイル書き出し
// ============================================================

export async function writeGeneratedFiles(
  code: GeneratedCode,
  outputDir: string,
): Promise<void> {
  for (const file of code.files) {
    const filePath = join(outputDir, file.path);
    const dir = join(filePath, "..");
    await Bun.write(filePath, file.content);
  }
}

// ============================================================
// JSON パース
// ============================================================

function parseGeneratedCodeJson(text: string): {
  files: GeneratedFile[];
  buildable: boolean;
} {
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : text.trim();

  try {
    return JSON.parse(jsonStr);
  } catch {
    throw new Error(`GeneratedCode JSON のパースに失敗:\n${jsonStr.slice(0, 200)}...`);
  }
}
