# Easy Poster - ポスター作成ツール

## 概要

Easy PosterはGitHub Pagesで動作するWebベースのポスター作成ツールです。直感的なインターフェースで高品質なポスターを作成できます。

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

### 1. テキスト要素
```javascript
// テキストレイヤーの機能
- 日本語フォント対応（Noto Sans JP）
- フォントサイズ、色、配置調整
- インライン編集
- フォントファミリー選択（Noto Sans JP, Inter, serif, monospace）
- フォントウェイト（標準、太字）
- テキスト配置（左揃え、中央揃え、右揃え）
```

### 2. 画像要素
```javascript
// 画像機能
- 対応形式: jpg, png, gif, webp
- ドラッグ&ドロップ対応
- リサイズ、位置調整
- オブジェクトフィット: cover
```

### 3. レイヤー管理
```javascript
// レイヤーシステム
- レイヤー一覧表示
- 表示/非表示切り替え
- レイヤー削除
- 選択状態管理
- Z-index による重ね順
```

### 4. 背景設定
```javascript
// 背景オプション
const backgroundOptions = {
  solid: "単色背景",
  linear: "線形グラデーション", 
  radial: "放射状グラデーション"
};

// カラーピッカー対応
- メインカラー選択
- グラデーション2色選択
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

### 7. テンプレート
```javascript
const templates = {
  blank: "空白キャンバス",
  event: "イベント用（紫グラデーション）",
  sale: "セール用（ピンクグラデーション）", 
  announcement: "お知らせ用（ブルーグラデーション）"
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

## データ構造

```javascript
// レイヤー構造
interface Layer {
  id: string;           // 一意識別子
  type: 'text' | 'image';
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
3. テンプレート選択またはテキスト/画像追加
4. プロパティ調整
5. PNG/JPEG/PDFでエクスポート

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