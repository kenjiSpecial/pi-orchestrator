---
title: "docs: README.md を作成"
type: docs
status: completed
date: 2026-02-20
---

# docs: README.md を作成

## 概要

Pi Orchestrator プロジェクトに README.md がないため新規作成する。初回ユーザーがセットアップ〜実行まで迷わないドキュメントを目指す。

## README 構成

### 1. ヘッダー
- プロジェクト名 + 一行説明
- 「Figma デザイン → React + TypeScript コードを自動生成するマルチエージェントシステム」

### 2. 特徴
- 5エージェント（Design Analyzer / Coder / Reviewer / Feedback Handler / Orchestrator）
- 状態マシンによるパイプライン制御
- 自動レビュー + 最大3回リトライ
- CLI / Pi Extension の2モード

### 3. アーキテクチャ図（Mermaid）

```mermaid
graph LR
    A[入力: Figma URL / Screenshot] --> B[Design Analyzer]
    B --> C[Coder]
    C --> D[Reviewer]
    D -->|pass| E[完了 → output/]
    D -->|fail & iteration < 3| C
    D -->|fail & iteration >= 3| F[エスカレーション]
```

### 4. 前提条件
- Bun >= 1.2
- Anthropic API Key（必須）
- Figma Personal Access Token（Figma URL 使用時のみ）
- Pi CLI（Extension モード使用時のみ）
- **Node.js では動作しない**旨を明記

### 5. セットアップ手順
```
git clone → bun install → cp .env.example .env → APIキー設定
```

### 6. 使い方

#### CLI
```bash
bun run src/cli.ts --figma <url>
bun run src/cli.ts --screenshot <path>
bun run src/cli.ts -f <url> -s <path>
bun run src/cli.ts -t <task-id> -f <url>
```

全オプション表:
| オプション | 短縮 | 説明 | デフォルト |
|---|---|---|---|
| `--figma` | `-f` | Figma URL | - |
| `--screenshot` | `-s` | スクリーンショットパス | - |
| `--task-id` | `-t` | タスクID | UUID自動生成 |
| `--help` | `-h` | ヘルプ表示 | - |

#### Pi Extension
```bash
pi -e ./src/extension.ts
```
利用可能ツール: `analyze_design`, `generate_code`, `review_code`, `parse_feedback`, `run_pipeline`

### 7. 出力物
- `output/<taskId>/src/components/` — 生成された React コンポーネント（.tsx + .module.css）
- `output/<taskId>/pipeline.json` — パイプライン状態（永続化用）

### 8. プロジェクト構造
CLAUDE.md のディレクトリ構成をベースに記載。`prompts/` はエージェント仕様のリファレンス（実行時はコード内インラインプロンプトを使用）であることを正直に記載。

### 9. エージェント詳細
各エージェントの1-2行説明 + 入出力型

| エージェント | 入力 | 出力 | 役割 |
|---|---|---|---|
| Design Analyzer | Figma URL / Screenshot | DesignSpec | UIデザインを構造化仕様に変換 |
| Coder | DesignSpec + ReviewFeedback? | GeneratedCode | React+TSコード生成 |
| Reviewer | GeneratedCode + DesignSpec | ReviewResult | 4軸スコアリング(fidelity 35%, codeQuality 25%, typesSafety 20%, accessibility 20%) |
| Feedback Handler | 自然言語入力 | TaskRequest | ユーザー入力を構造化 |
| Orchestrator | TaskRequest | 完了/エスカレーション | パイプライン全体の制御 |

### 10. レビュー基準
- pass: overall >= 70, errors = 0
- fail → リトライ（フィードバック付き）
- 3回失敗 → エスカレーション（人間の判断を要求）

### 11. 設定（.env）
| 変数 | 必須 | 説明 |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | 全エージェントが使用（Claude Sonnet 4.5） |
| `FIGMA_TOKEN` | Figma使用時 | Figma Personal Access Token |

※ `.env.example` に `OPENAI_API_KEY` / `GOOGLE_API_KEY` があるが、現在の実装は Anthropic のみ対応

### 12. 開発
```bash
bun run typecheck  # tsc --noEmit
```

### 13. 対応 Figma URL 形式
- `figma.com/design/<FILE_ID>/...`
- `figma.com/file/<FILE_ID>/...`
- `?node-id=` パラメータでスコープ指定可

### 14. 制限事項
- LLM: Anthropic API (Claude Sonnet 4.5) のみ対応
- maxIterations: 3 固定（設定変更不可）
- 1実行あたり最低3回、最大9回の LLM 呼び出し（API コストに注意）
- エスカレーション後の自動再開は未実装
- テストは未整備

### 15. ライセンス
- 確認が必要（package.json に記載なし）

## Acceptance Criteria

- [x] `README.md` がプロジェクトルートに作成されている
- [x] 初回ユーザーがセットアップから実行まで完結できる
- [x] Mermaid によるアーキテクチャ図が含まれている
- [x] CLI 全オプションが記載されている
- [x] `prompts/` の実態が正直に説明されている

## 未解決の質問

1. **ライセンス**: OSS 公開するか。何のライセンスか。→ 不明なら「ライセンス未定」として省略
2. **Pi フレームワークのインストール**: `bun install` だけで解決するか、別途手順が必要か
3. **言語**: 日本語 README で OK か（CLI出力・CLAUDE.md が日本語のため日本語が自然）
