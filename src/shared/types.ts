// ============================================================
// Design Analyzer → Coder: DesignSpec
// ============================================================

export interface DesignSpec {
  id: string;
  sourceType: "figma" | "screenshot" | "both";
  components: ComponentSpec[];
  designTokens: DesignTokens;
  layout: LayoutSpec;
  metadata: {
    figmaFileId?: string;
    figmaNodeIds?: string[];
    screenshotPath?: string;
    analyzedAt: string;
  };
}

export interface ComponentSpec {
  name: string;
  type: "page" | "section" | "component" | "atom";
  description: string;
  props: PropSpec[];
  children: string[];
  styles: StyleSpec;
  interactions: InteractionSpec[];
}

export interface PropSpec {
  name: string;
  type: string;
  required: boolean;
  defaultValue?: string;
  description: string;
}

export interface StyleSpec {
  layout: "flex" | "grid" | "block" | "inline";
  direction?: "row" | "column";
  gap?: string;
  padding?: string;
  margin?: string;
  width?: string;
  height?: string;
  backgroundColor?: string;
  borderRadius?: string;
  boxShadow?: string;
  custom?: Record<string, string>;
}

export interface InteractionSpec {
  trigger: "click" | "hover" | "focus" | "submit";
  action: string;
  description: string;
}

export interface LayoutSpec {
  type: "flex" | "grid";
  direction?: "row" | "column";
  gap?: string;
  responsive?: ResponsiveBreakpoint[];
}

export interface ResponsiveBreakpoint {
  breakpoint: string;
  changes: Partial<LayoutSpec>;
}

export interface DesignTokens {
  colors: Record<string, string>;
  typography: Record<string, TypographyToken>;
  spacing: Record<string, string>;
  borderRadius: Record<string, string>;
}

export interface TypographyToken {
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  letterSpacing?: string;
}

// ============================================================
// Coder → Reviewer: GeneratedCode
// ============================================================

export interface GeneratedCode {
  taskId: string;
  specId: string;
  files: GeneratedFile[];
  buildable: boolean;
  iteration: number;
  previousFeedback?: ReviewFeedback;
}

export interface GeneratedFile {
  path: string;
  content: string;
  language: "tsx" | "ts" | "css" | "json";
}

// ============================================================
// Reviewer → Orchestrator: ReviewResult
// ============================================================

export interface ReviewResult {
  taskId: string;
  pass: boolean;
  score: ReviewScore;
  feedback: ReviewFeedback;
}

export interface ReviewScore {
  overall: number;
  fidelity: number;
  codeQuality: number;
  accessibility: number;
  typesSafety: number;
}

export interface ReviewFeedback {
  summary: string;
  issues: ReviewIssue[];
  suggestions: string[];
}

export interface ReviewIssue {
  severity: "error" | "warning" | "info";
  category: "fidelity" | "quality" | "a11y" | "types" | "build";
  file: string;
  description: string;
  suggestion?: string;
}

// ============================================================
// Feedback Handler → Orchestrator: TaskRequest
// ============================================================

export interface TaskRequest {
  id: string;
  source: "cli" | "slack" | "github";
  type: "new" | "feedback" | "approval" | "cancellation";
  content: string;
  structured: {
    action: "create_component" | "modify" | "approve" | "reject";
    targetTaskId?: string;
    designUrl?: string;
    screenshotPath?: string;
    constraints?: string[];
  };
}

// ============================================================
// Reviewer 評価基準
// ============================================================

export const REVIEW_CRITERIA = {
  passThreshold: { overall: 70, maxErrors: 0 },

  weights: {
    fidelity: 0.35,
    codeQuality: 0.25,
    typesSafety: 0.20,
    accessibility: 0.20,
  },

  checks: {
    fidelity: [
      "コンポーネント構成がデザインと一致するか",
      "色・フォント・スペーシングがdesign tokensと一致するか",
      "レイアウト（flex/grid）がデザインの構造を反映しているか",
      "レスポンシブ対応（指定されている場合）",
    ],
    codeQuality: [
      "React ベストプラクティス（hooks、コンポーネント分割）",
      "重複コードの最小化",
      "適切なファイル分割",
    ],
    typesSafety: [
      "props に適切な型定義があるか",
      "any の使用を回避しているか",
      "null/undefined の安全な処理",
    ],
    accessibility: [
      "セマンティック HTML の使用",
      "ARIA ラベルの適切な付与",
      "キーボードナビゲーション",
    ],
  },
} as const;
