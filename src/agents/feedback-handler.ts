import { Agent } from "@mariozechner/pi-agent-core";
import { getModel } from "@mariozechner/pi-ai";
import { randomUUID } from "node:crypto";
import type { TaskRequest } from "../shared/types";

// ============================================================
// 自然言語 → TaskRequest 構造化
// ============================================================

function buildParserPrompt(): string {
  return `あなたはユーザーの入力を構造化する専門家です。
ユーザーのメッセージを解析し、以下のJSON形式の TaskRequest に変換してください。

## 出力形式（JSON のみ）

\`\`\`json
{
  "type": "new" | "feedback" | "approval" | "cancellation",
  "structured": {
    "action": "create_component" | "modify" | "approve" | "reject",
    "targetTaskId": "既存タスクIDまたはnull",
    "designUrl": "Figma URLまたはnull",
    "screenshotPath": "画像パスまたはnull",
    "constraints": ["Tailwind使用", "ダークモード対応"]
  }
}
\`\`\`

## 判定ルール
- Figma URL が含まれる → type: "new", action: "create_component"
- "修正して" "変更して" 等 → type: "feedback", action: "modify"
- "OK" "承認" "LGTM" 等 → type: "approval", action: "approve"
- "キャンセル" "やめて" 等 → type: "cancellation", action: "reject"
- "Tailwind" "shadcn" 等のライブラリ指定 → constraints に追加`;
}

export async function parseUserInput(
  input: string,
  source: "cli" | "slack" | "github" = "cli",
): Promise<TaskRequest> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY が設定されていません");

  const model = getModel("anthropic", "claude-sonnet-4-5-20250929");
  const agent = new Agent({
    initialState: {
      systemPrompt: buildParserPrompt(),
      model,
      tools: [],
    },
    getApiKey: () => apiKey,
  });

  await agent.prompt(`以下のユーザー入力を TaskRequest JSON に変換してください:\n\n${input}`);

  const messages = agent.state.messages;
  const lastAssistant = messages.filter((m) => m.role === "assistant").pop();
  if (!lastAssistant) throw new Error("LLMからの応答がありません");

  const textContent = lastAssistant.content
    .filter((c): c is { type: "text"; text: string } => c.type === "text")
    .map((c) => c.text)
    .join("");

  const jsonMatch = textContent.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : textContent.trim();

  const parsed = JSON.parse(jsonStr);

  return {
    id: randomUUID(),
    source,
    content: input,
    type: parsed.type,
    structured: parsed.structured,
  };
}
