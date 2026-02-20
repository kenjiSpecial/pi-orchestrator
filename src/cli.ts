import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { runPipeline } from "./orchestrator";
import type { PipelineContext } from "./shared/state-machine";

// ============================================================
// CLI エントリポイント
// ============================================================

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    figma: { type: "string", short: "f" },
    screenshot: { type: "string", short: "s" },
    "task-id": { type: "string", short: "t" },
    help: { type: "boolean", short: "h" },
  },
  strict: true,
});

if (values.help || (!values.figma && !values.screenshot)) {
  console.log(`
Pi Orchestrator - Figmaデザインからコードを自動生成

使い方:
  bun run src/cli.ts --figma <url>         Figma URLから生成
  bun run src/cli.ts --screenshot <path>   スクリーンショットから生成
  bun run src/cli.ts -f <url> -s <path>    両方を使用

オプション:
  -f, --figma <url>        Figma ファイルURL
  -s, --screenshot <path>  スクリーンショット画像パス
  -t, --task-id <id>       タスクID（デフォルト: 自動生成）
  -h, --help               このヘルプを表示
`);
  process.exit(values.help ? 0 : 1);
}

const taskId = values["task-id"] ?? randomUUID();

console.log(`\n=== Pi Orchestrator ===`);
console.log(`Task ID: ${taskId}`);
if (values.figma) console.log(`Figma URL: ${values.figma}`);
if (values.screenshot) console.log(`Screenshot: ${values.screenshot}`);
console.log("");

const stateIcons: Record<string, string> = {
  pending: "[ ]",
  analyzing_design: "[~]",
  spec_ready: "[v]",
  generating_code: "[~]",
  code_ready: "[v]",
  reviewing: "[~]",
  review_passed: "[v]",
  review_failed: "[x]",
  escalated: "[!]",
  completed: "[v]",
  failed: "[x]",
  cancelled: "[-]",
};

function formatProgress(message: string, ctx: PipelineContext): void {
  const icon = stateIcons[ctx.state] ?? "[?]";
  console.log(`${icon} [${ctx.state}] ${message}`);
}

const result = await runPipeline({
  taskId,
  figmaUrl: values.figma,
  screenshotPath: values.screenshot,
  onProgress: formatProgress,
});

console.log(`\n=== 結果 ===`);
console.log(`状態: ${result.state}`);
console.log(`イテレーション: ${result.iteration}`);

if (result.spec) {
  console.log(`コンポーネント数: ${result.spec.components.length}`);
}

if (result.code) {
  console.log(`生成ファイル数: ${result.code.files.length}`);
  console.log(`出力先: output/${taskId}/`);
}

if (result.reviewResult) {
  const s = result.reviewResult.score;
  console.log(`\nレビュースコア:`);
  console.log(`  overall:       ${s.overall}/100`);
  console.log(`  fidelity:      ${s.fidelity}/100`);
  console.log(`  codeQuality:   ${s.codeQuality}/100`);
  console.log(`  typesSafety:   ${s.typesSafety}/100`);
  console.log(`  accessibility: ${s.accessibility}/100`);
}

if (result.state === "escalated") {
  console.log(`\n[!] 3回のイテレーションで品質基準を満たせませんでした。`);
  console.log(`    出力されたコードを手動で確認してください: output/${taskId}/`);
}

process.exit(result.state === "completed" ? 0 : 1);
