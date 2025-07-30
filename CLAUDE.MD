# Easy Poster - 学術ポスター作成ツール

## 概要

Easy PosterはGitHub Pagesで動作するWebベースの学術ポスター作成ツールです。研究発表用のポスターを直感的に作成できます。

## 技術仕様

### フロントエンド
- **HTML5**: セマンティックマークアップ
- **CSS3**: モダンUI、レスポンシブデザイン  
- **JavaScript ES6+**: クラスベース設計

### 外部ライブラリ
- **html2canvas**: 画像エクスポート
- **jsPDF**: PDF生成
- **Font Awesome**: アイコン
- **Google Fonts**: Noto Sans JP, Inter

## 実装済み機能

### 1. 学術ポスター要素
```javascript
// 学術ポスター専用要素
const posterElements = {
  title: "ポスタータイトル（青背景・白文字・太字）",
  author: "著者名（青背景・白文字・太字）",
  abstract: "概要（見出し+本文構造）",
  background: "背景（見出し+本文構造）",
  method: "研究の方法（見出し+本文構造）",
  results: "結果（見出し+本文構造）",
  discussion: "考察（見出し+本文構造）",
  conclusion: "まとめ（見出し+本文構造）",
  references: "引用参考文献（見出し+本文構造）",
  acknowledgments: "謝辞（見出し+本文構造）"
};
```

### 2. 構造化要素デザイン
```javascript
// セクション要素の構造
- 見出し: 青背景（#3b82f6）+ 白文字 + 太字
- 本文: 灰色背景（#f8fafc）+ 黒文字
- 見出しテキスト: 編集可能
- 本文テキスト: 編集可能
- 文字色: カスタマイズ可能
```

### 3. テキスト要素
```javascript
// 基本テキスト機能
- 日本語フォント対応（Noto Sans JP）
- フォントサイズ、色、配置調整
- インライン編集
- フォントファミリー選択（Noto Sans JP, Inter, serif, monospace）
- フォントウェイト（標準、太字）
- テキスト配置（左揃え、中央揃え、右揃え）
```

### 4. 画像要素
```javascript
// 画像機能
- 対応形式: jpg, png, gif, webp
- ドラッグ&ドロップ対応
- リサイズ、位置調整
- オブジェクトフィット: cover
```

### 5. レイヤー管理
```javascript
// レイヤーシステム
- レイヤー一覧表示
- 表示/非表示切り替え
- レイヤー削除
- 選択状態管理
- Z-index による重ね順
```

### 6. 背景設定
```javascript
// 背景オプション（シンプル化）
const backgroundOptions = {
  solid: "単色背景のみ"
};

// カラーピッカー対応
- 背景色選択
```

### 5. キャンバス操作
```javascript
// キャンバス機能
- ズームイン/アウト（0.3x - 3x）
- 画面フィット
- ドラッグによる要素移動
- リサイズハンドル（8方向）
- 選択状態の視覚フィードバック
```

### 6. サイズ設定
```javascript
const canvasSizes = {
  a4: { width: 595, height: 842 },      // A4サイズ
  a3: { width: 842, height: 1191 },     // A3サイズ  
  letter: { width: 612, height: 792 },  // Letterサイズ
  square: { width: 400, height: 400 },  // 正方形
  custom: "カスタムサイズ"               // 自由設定
};
```

### 9. テンプレート
```javascript
const templates = {
  blank: "空白キャンバス",
  academic: "学術ポスター（タイトル+著者セット）"
};
```

### 8. エクスポート機能
```javascript
const exportFormats = {
  png: "PNG画像",
  jpg: "JPEG画像", 
  pdf: "PDFファイル"
};

const qualityOptions = {
  low: "72 DPI",
  medium: "150 DPI",
  high: "300 DPI"
};
```

### 9. 操作履歴
```javascript
// 履歴管理
- 元に戻す/やり直し機能
- 最大50操作の履歴保存
- 状態の自動保存
- キーボードショートカット（Ctrl+Z, Ctrl+Y）
```

### 10. キーボードショートカット
```javascript
const shortcuts = {
  "Ctrl+Z": "元に戻す",
  "Ctrl+Shift+Z": "やり直し", 
  "Ctrl+Y": "やり直し",
  "Delete": "選択要素を削除"
};
```

## UI構成

### ヘッダー
- ロゴ・タイトル
- プレビューボタン
- エクスポートボタン

### サイドバー（左）
- レイヤー管理
- 要素追加（テキスト、画像）
- 学術ポスター要素追加
- 背景設定
- キャンバスサイズ設定
- テンプレート選択

### メインエリア
- キャンバス表示
- ズーム・操作ツール

### プロパティパネル（右）
- 選択要素のプロパティ編集
- 位置・サイズ調整
- テキスト詳細設定
- セクション見出し・本文編集
- 文字色カスタマイズ

## データ構造

```javascript
// レイヤー構造
interface Layer {
  id: string;           // 一意識別子
  type: 'text' | 'image' | 'title' | 'author' | 'section';
  name: string;         // 表示名
  visible: boolean;     // 表示フラグ
  x: number;           // X座標
  y: number;           // Y座標  
  width: number;       // 幅
  height: number;      // 高さ
  
  // テキスト固有
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: string;
  color?: string;
  textAlign?: string;
  backgroundColor?: string;
  
  // セクション固有
  heading?: string;
  content?: string;
  headingColor?: string;
  contentColor?: string;
  
  // 画像固有
  src?: string;
}

// アプリ状態
interface AppState {
  layers: Layer[];
  selectedLayer: Layer | null;
  layerCounter: number;
  history: State[];
  historyIndex: number;
  zoom: number;
}
```

## レスポンシブ対応

```css
/* ブレークポイント */
@media (max-width: 1024px) {
  /* タブレット表示 */
  .main-content { flex-direction: column; }
  .sidebar, .properties-panel { height: 200px; }
  .canvas { transform: scale(0.7); }
}

@media (max-width: 768px) {
  /* モバイル表示 */
  .header-content { flex-direction: column; }
  .canvas { transform: scale(0.5); }
  .templates-grid { grid-template-columns: 1fr; }
}
```

## GitHub Pages対応

- **静的ファイルのみ**: サーバーサイド処理不要
- **CDN利用**: 外部ライブラリはCDNから読み込み
- **HTTPS対応**: セキュアな配信
- **クロスブラウザ**: モダンブラウザ対応

## ファイル構成

```
easy-poster/
├── index.html          # メインHTML（3,400行）
├── styles.css          # スタイルシート（1,100行）  
├── script.js          # JavaScript機能（800行）
├── README.md          # プロジェクト概要
└── CLAUDE.MD          # 技術仕様書（本ファイル）
```

## パフォーマンス最適化

```javascript
// 実装済み最適化
- デバウンス処理によるリアルタイム更新
- 要素選択時のみリサイズハンドル表示
- 効率的なDOM操作
- CSSトランジションによるスムーズなアニメーション
- 画像の遅延読み込み対応
```

## ブラウザサポート

- **Chrome**: 80+
- **Firefox**: 80+  
- **Safari**: 13+
- **Edge**: 80+

## 使用方法

1. GitHub Pagesでデプロイ
2. ブラウザでアクセス
3. 学術ポスターテンプレート選択
4. ポスター要素（タイトル、著者、概要等）を追加
5. 見出しと本文を編集
6. 文字色・背景色を調整
7. 画像を必要に応じて追加
8. PNG/JPEG/PDFでエクスポート

## 今後の拡張可能性

### 高度な機能
- グリッドシステム
- スナップ機能
- 複数ページ対応
- アニメーション機能

### デザイン支援  
- カラーパレット提案
- タイポグラフィガイド
- レイアウト自動調整

### 協働機能
- リアルタイム共同編集
- コメント機能
- バージョン管理

## 開発情報

- **作成日**: 2025-07-30
- **バージョン**: 1.0.0
- **作成者**: Claude (Anthropic)
- **ライセンス**: MIT License
- **GitHub Pages対応**: ✅
- **PWA対応**: 将来対応予定