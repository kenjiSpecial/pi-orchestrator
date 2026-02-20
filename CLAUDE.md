# Pi Orchestrator

## 概要

Pi Extension ベースのマルチエージェントシステム。Figmaデザインからwebフロントエンドコード（React + TypeScript）を自動生成する。
5つのエージェント（Design Analyzer, Coder, Reviewer, Feedback Handler, Orchestrator）を `registerTool` でツールとして登録し、状態マシンでワークフローを制御する。

## 技術スタック

- **ランタイム**: Bun
- **フレームワーク**: Pi (pi-mono) — `@mariozechner/pi-coding-agent`, `pi-ai`, `pi-agent-core`
- **API**: Figma REST API, Anthropic API
- **出力**: React + TypeScript + CSS Modules

## ディレクトリ構成

- `src/shared/types.ts` — 全エージェント間インターフェース定義
- `src/shared/state-machine.ts` — パイプライン状態マシン
- `src/shared/context.ts` — PipelineContext CRUD（ファイルベース永続化）
- `src/agents/` — 各エージェント実装
- `src/orchestrator.ts` — メインオーケストレーター
- `src/extension.ts` — Pi Extension エントリポイント
- `src/cli.ts` — CLI エントリポイント
- `prompts/` — エージェントプロンプト
- `output/` — 生成物の出力先

## 実行方法

```bash
# CLI から実行
bun run src/cli.ts --figma <url>
bun run src/cli.ts --screenshot <path>

# Pi Extension として起動
pi -e ./src/extension.ts
```

## 開発ルール

- TypeScript strict モード
- Bun ネイティブ API を優先
- 外部ライブラリは最小限に
- エージェント間のデータは `src/shared/types.ts` の型定義に従う
- プロンプトは `prompts/` に外部化する
- API キーは `.env` で管理、コードにハードコードしない
