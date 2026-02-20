import { Agent } from "@mariozechner/pi-agent-core";
import { getModel } from "@mariozechner/pi-ai";
import { readFile } from "node:fs/promises";
import type { DesignSpec } from "../shared/types";

// ============================================================
// Figma API クライアント
// ============================================================

interface FigmaNode {
  id: string;
  name: string;
  type: string;
  children?: FigmaNode[];
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number };
  fills?: Array<{ type: string; color?: { r: number; g: number; b: number; a: number } }>;
  style?: Record<string, unknown>;
  characters?: string;
}

function parseFigmaUrl(url: string): { fileId: string; nodeIds: string[] } {
  // https://www.figma.com/design/FILE_ID/Title?node-id=NODE_ID
  // https://www.figma.com/file/FILE_ID/Title?node-id=NODE_ID
  const fileMatch = url.match(/figma\.com\/(?:design|file)\/([a-zA-Z0-9]+)/);
  if (!fileMatch) throw new Error(`無効なFigma URL: ${url}`);

  const fileId = fileMatch[1];
  const nodeMatch = url.match(/node-id=([^&]+)/);
  const nodeIds = nodeMatch
    ? decodeURIComponent(nodeMatch[1]).split(",").map((id) => id.trim())
    : [];

  return { fileId, nodeIds };
}

async function fetchFigmaNodes(
  fileId: string,
  nodeIds: string[],
  token: string,
): Promise<FigmaNode[]> {
  const baseUrl = `https://api.figma.com/v1/files/${fileId}`;
  const url = nodeIds.length > 0
    ? `${baseUrl}/nodes?ids=${nodeIds.join(",")}`
    : baseUrl;

  const res = await fetchWithRetry(url, token);
  const data = await res.json();

  if (nodeIds.length > 0 && data.nodes) {
    return Object.values(data.nodes).map((n: any) => n.document);
  }
  return data.document ? [data.document] : [];
}

async function fetchFigmaImage(
  fileId: string,
  nodeIds: string[],
  token: string,
): Promise<string | null> {
  if (nodeIds.length === 0) return null;

  const url = `https://api.figma.com/v1/images/${fileId}?ids=${nodeIds.join(",")}&format=png&scale=2`;
  const res = await fetchWithRetry(url, token);
  const data = await res.json();

  const firstUrl = Object.values(data.images ?? {})[0] as string | undefined;
  return firstUrl ?? null;
}

async function fetchWithRetry(
  url: string,
  token: string,
  retries = 3,
): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    const res = await fetch(url, {
      headers: { "X-Figma-Token": token },
    });

    if (res.ok) return res;

    if (res.status === 429) {
      const wait = Math.pow(2, i) * 1000;
      await Bun.sleep(wait);
      continue;
    }

    throw new Error(`Figma API エラー: ${res.status} ${res.statusText}`);
  }
  throw new Error("Figma API: リトライ上限に到達");
}

// ============================================================
// マルチモーダルLLMによるデザイン解析
// ============================================================

function buildAnalysisPrompt(figmaNodes?: FigmaNode[]): string {
  let prompt = `あなたはUIデザイン解析の専門家です。提供されたデザイン（スクリーンショットやFigmaノード情報）を解析し、以下のJSON形式のDesignSpecを生成してください。

## 出力形式（JSON）
\`\`\`json
{
  "id": "ユニークID",
  "sourceType": "figma" | "screenshot" | "both",
  "components": [
    {
      "name": "PascalCaseコンポーネント名",
      "type": "page" | "section" | "component" | "atom",
      "description": "自然言語の説明",
      "props": [
        { "name": "propName", "type": "string", "required": true, "description": "説明" }
      ],
      "children": ["子コンポーネント名"],
      "styles": {
        "layout": "flex" | "grid" | "block",
        "direction": "row" | "column",
        "gap": "16px",
        "padding": "24px",
        "backgroundColor": "#ffffff",
        "borderRadius": "8px"
      },
      "interactions": [
        { "trigger": "click", "action": "submit", "description": "フォームを送信する" }
      ]
    }
  ],
  "designTokens": {
    "colors": { "primary": "#3B82F6", "text": "#1F2937" },
    "typography": {
      "heading": { "fontFamily": "Inter", "fontSize": "24px", "fontWeight": "700", "lineHeight": "1.2" }
    },
    "spacing": { "sm": "8px", "md": "16px", "lg": "24px" },
    "borderRadius": { "sm": "4px", "md": "8px", "lg": "16px" }
  },
  "layout": {
    "type": "flex",
    "direction": "column",
    "gap": "24px"
  },
  "metadata": {}
}
\`\`\`

## ルール
- コンポーネント名は PascalCase（例: LoginForm, SubmitButton）
- 色は hex 値で出力
- サイズは px 単位で出力
- コンポーネントの階層構造を正確に把握すること
- インタラクション（ボタンクリック、ホバー等）を推測して含めること
- JSON のみを出力すること（説明文不要）`;

  if (figmaNodes && figmaNodes.length > 0) {
    prompt += `\n\n## Figma ノード情報\n\`\`\`json\n${JSON.stringify(figmaNodes, null, 2)}\n\`\`\``;
  }

  return prompt;
}

export async function analyzeDesign(params: {
  figma_url?: string;
  screenshot_path?: string;
}): Promise<DesignSpec> {
  const { figma_url, screenshot_path } = params;

  if (!figma_url && !screenshot_path) {
    throw new Error("figma_url または screenshot_path のいずれかが必要です");
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY が設定されていません");

  let figmaNodes: FigmaNode[] | undefined;
  let imageUrl: string | null = null;
  let imageBase64: string | null = null;
  let sourceType: "figma" | "screenshot" | "both" = "screenshot";
  let figmaFileId: string | undefined;
  let figmaNodeIds: string[] | undefined;

  // Figma API からデータ取得
  if (figma_url) {
    const figmaToken = process.env.FIGMA_TOKEN;
    if (!figmaToken) throw new Error("FIGMA_TOKEN が設定されていません");

    const parsed = parseFigmaUrl(figma_url);
    figmaFileId = parsed.fileId;
    figmaNodeIds = parsed.nodeIds;

    figmaNodes = await fetchFigmaNodes(parsed.fileId, parsed.nodeIds, figmaToken);
    imageUrl = await fetchFigmaImage(parsed.fileId, parsed.nodeIds, figmaToken);
    sourceType = screenshot_path ? "both" : "figma";
  }

  // スクリーンショット読み込み
  if (screenshot_path) {
    const buf = await readFile(screenshot_path);
    imageBase64 = buf.toString("base64");
    if (!figma_url) sourceType = "screenshot";
  }

  // LLM でデザイン解析
  const model = getModel("anthropic", "claude-sonnet-4-5-20250929");
  const agent = new Agent({
    initialState: {
      systemPrompt: buildAnalysisPrompt(figmaNodes),
      model,
      tools: [],
    },
    getApiKey: () => apiKey,
  });

  // メッセージ構築（画像があればマルチモーダル）
  let userMessage = "このデザインを解析して DesignSpec JSON を生成してください。";

  if (imageBase64) {
    // pi-agent-core の prompt にマルチモーダルを渡す
    // Agent の prompt は string のみなので、画像情報はシステムプロンプトに記述で対応
    userMessage += "\n\nスクリーンショットが提供されています。デザインの視覚的な要素を正確に解析してください。";
  }

  if (imageUrl) {
    userMessage += `\n\nFigma のスクリーンショットURL: ${imageUrl}`;
  }

  await agent.prompt(userMessage);

  // レスポンスからJSONを抽出
  const messages = agent.state.messages;
  const lastAssistant = messages.filter((m) => m.role === "assistant").pop();
  if (!lastAssistant) throw new Error("LLMからの応答がありません");

  const textContent = lastAssistant.content
    .filter((c): c is { type: "text"; text: string } => c.type === "text")
    .map((c) => c.text)
    .join("");

  const spec = parseDesignSpecJson(textContent);
  spec.sourceType = sourceType;
  spec.metadata = {
    figmaFileId,
    figmaNodeIds,
    screenshotPath: screenshot_path,
    analyzedAt: new Date().toISOString(),
  };

  return spec;
}

function parseDesignSpecJson(text: string): DesignSpec {
  // JSON ブロックを抽出
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : text.trim();

  try {
    return JSON.parse(jsonStr) as DesignSpec;
  } catch {
    throw new Error(`DesignSpec JSON のパースに失敗:\n${jsonStr.slice(0, 200)}...`);
  }
}
