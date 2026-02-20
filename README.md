# Pi Orchestrator

Figma デザインから React + TypeScript のフロントエンドコードを自動生成するマルチエージェントシステム。

[Pi Extension](https://github.com/niclas-niclas/pi-mono) ベースで、5つの専門エージェントが状態マシン駆動のパイプラインで協調動作する。

## 特徴

- **マルチエージェント構成** — Design Analyzer / Coder / Reviewer / Feedback Handler / Orchestrator
- **状態マシン駆動** — 11状態の明示的パイプライン制御
- **自動レビュー + リトライ** — 4軸スコアリングで品質担保、不合格時は最大3回自動修正
- **エスカレーション** — 自動修正の限界を超えた場合は人間に判断を委譲
- **デュアルインターフェース** — CLI（直接実行）と Pi Extension（対話的ツール）

## アーキテクチャ

```mermaid
graph LR
    A[入力: Figma URL / Screenshot] --> B[Design Analyzer]
    B -->|DesignSpec| C[Coder]
    C -->|GeneratedCode| D[Reviewer]
    D -->|pass: overall ≥ 70| E["完了 → output/"]
    D -->|fail & iteration < 3| C
    D -->|fail & iteration ≥ 3| F[エスカレーション]
```

### エージェント

| エージェント | 入力 | 出力 | 役割 |
|---|---|---|---|
| Design Analyzer | Figma URL / Screenshot | `DesignSpec` | UI デザインを構造化仕様に変換 |
| Coder | `DesignSpec` + `ReviewFeedback?` | `GeneratedCode` | React + TypeScript + CSS Modules コード生成 |
| Reviewer | `GeneratedCode` + `DesignSpec` | `ReviewResult` | 4軸スコアリングで品質評価 |
| Feedback Handler | 自然言語入力 | `TaskRequest` | ユーザー入力を構造化リクエストに変換 |
| Orchestrator | `TaskRequest` | 完了 / エスカレーション | パイプライン全体の制御 |

### レビュー基準

| 軸 | 重み | チェック内容 |
|---|---|---|
| Fidelity | 35% | デザイン再現度 |
| Code Quality | 25% | コード品質・可読性 |
| Types Safety | 20% | 型安全性（`any` 禁止） |
| Accessibility | 20% | セマンティック HTML・ARIA・キーボード操作 |

**合格条件**: overall ≥ 70 かつ errors = 0

## 前提条件

- [Bun](https://bun.sh/) >= 1.2（Node.js では動作しない）
- [Anthropic API Key](https://console.anthropic.com/)（必須）
- [Figma Personal Access Token](https://help.figma.com/hc/en-us/articles/8085703771159)（Figma URL 使用時のみ）
- [Pi CLI](https://github.com/niclas-niclas/pi-mono)（Extension モード使用時のみ）

## セットアップ

```bash
git clone <repository-url>
cd pi-orchestrator
bun install
cp .env.example .env
```

`.env` を編集して API キーを設定:

```env
ANTHROPIC_API_KEY=your_anthropic_api_key_here
FIGMA_TOKEN=your_figma_token_here          # Figma URL を使う場合のみ
```

## 使い方

### CLI

```bash
# Figma URL からコード生成
bun run src/cli.ts --figma <url>

# スクリーンショットからコード生成
bun run src/cli.ts --screenshot <path>

# 両方を入力に使用
bun run src/cli.ts -f <url> -s <path>

# タスク ID を指定
bun run src/cli.ts -t <task-id> -f <url>
```

| オプション | 短縮 | 説明 | デフォルト |
|---|---|---|---|
| `--figma` | `-f` | Figma URL | — |
| `--screenshot` | `-s` | スクリーンショット画像パス | — |
| `--task-id` | `-t` | タスク ID | UUID 自動生成 |
| `--help` | `-h` | ヘルプ表示 | — |

終了コード: `completed` → 0、それ以外 → 1

### Pi Extension

```bash
pi -e ./src/extension.ts
```

Pi の対話環境内で以下のツールが利用可能:

| ツール | 機能 |
|---|---|
| `analyze_design` | Figma URL / スクリーンショットからデザイン解析 |
| `generate_code` | DesignSpec からコード生成 |
| `review_code` | 生成コードのレビュー |
| `parse_feedback` | 自然言語入力の構造化 |
| `run_pipeline` | パイプライン一括実行 |

### 対応 Figma URL 形式

- `https://www.figma.com/design/<FILE_ID>/...`
- `https://www.figma.com/file/<FILE_ID>/...`
- `?node-id=` パラメータでスコープ指定可

## 出力

生成物は `output/<taskId>/` に保存される:

```
output/<taskId>/
├── src/components/     # React コンポーネント (.tsx + .module.css)
└── pipeline.json       # パイプライン状態
```

## プロジェクト構造

```
pi-orchestrator/
├── src/
│   ├── cli.ts                      # CLI エントリポイント
│   ├── extension.ts                # Pi Extension エントリポイント
│   ├── orchestrator.ts             # パイプライン実行エンジン
│   ├── agents/
│   │   ├── design-analyzer.ts      # Figma API + LLM デザイン解析
│   │   ├── coder.ts                # コード生成
│   │   ├── reviewer.ts             # コードレビュー
│   │   └── feedback-handler.ts     # ユーザー入力解析
│   └── shared/
│       ├── types.ts                # 全エージェント間の型定義
│       ├── state-machine.ts        # パイプライン状態マシン（11状態）
│       └── context.ts              # PipelineContext CRUD（ファイルベース永続化）
├── prompts/                        # エージェント仕様のリファレンス *
│   ├── design-analyzer.md
│   ├── coder.md
│   ├── reviewer.md
│   └── orchestrator.md
└── output/                         # 生成物の出力先（.gitignore 済み）
```

> \* `prompts/` 内のファイルはエージェント仕様のリファレンスドキュメントです。実行時のプロンプトは各エージェントの TypeScript 実装内でインライン構築されます。

## 開発

```bash
bun run typecheck  # tsc --noEmit
```

## 技術スタック

- **ランタイム**: Bun
- **フレームワーク**: Pi (`@mariozechner/pi-coding-agent`, `pi-ai`, `pi-agent-core`)
- **LLM**: Claude Sonnet 4.5 (Anthropic API)
- **外部 API**: Figma REST API
- **出力**: React 18+ / TypeScript (strict) / CSS Modules

## 制限事項

- LLM は Anthropic API (Claude Sonnet 4.5) のみ対応
- リトライ回数は 3 回固定（設定変更不可）
- 1 実行あたり最低 3 回、最大 9 回の LLM API 呼び出し
- エスカレーション後の自動再開は未実装
