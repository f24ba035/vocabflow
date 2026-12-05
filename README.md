# VocabFlow 環境構築・セットアップ手順書

完全無料構成（Googleスプレッドシート ＋ GAS ＋ PCブラウザ拡張機能 ＋ GitHub Pages PWA）で、別の環境や別アカウントへゼロから構築するための手順書です。

---

## 1. バックエンド構築（Googleスプレッドシート ＆ GAS）

### A. ブラウザから手動で構築する場合
1. Googleドライブで新しい **Googleスプレッドシート** を作成します（例：`VocabFlow DB`）。
2. 上部メニュー **「拡張機能」＞「Apps Script」** を開きます。
3. エディタに `gas/Code.gs` の内容をすべて貼り付けて保存します。
4. 左メニュー **「プロジェクトの設定（歯車）」** ＞ 下部 **「スクリプト プロパティ」** に以下を追加して保存します：
   - **プロパティ**：`API_TOKEN`
   - **値**：任意の推測されにくい文字列（例：`your-secret-token-here`）
5. 右上の **「デプロイ」＞「新しいデプロイ」** をクリック：
   - 種類の選択：**ウェブアプリ**
   - 次のユーザーとして実行：**自分**
   - アクセスできるユーザー：**全員**
6. **初回権限承認**：
   - エディタ上部の関数選択プルダウンから **`getOrCreateSheet`** を選んで **「▶ 実行」** を押します。
   - 「承認が必要です」→「詳細」→「（プロジェクト名）に移動」→「許可」をクリックします。
   - これで `words` シートが自動作成され、API が利用可能になります。
7. 発行された **ウェブアプリ URL**（`https://script.google.com/macros/s/.../exec`）を控えます。

### B. `clasp`（CLI）で構築する場合
1. 対象Googleアカウントで https://script.google.com/home/usersettings を開き、**Google Apps Script API** をオンにします。
2. ターミナルで実行します：
   ```bash
   clasp login
   cd vocab-app/gas
   rm -f .clasp.json
   clasp create --type sheets --title "VocabFlow DB"
   clasp push -f
   clasp deploy -d "v1.0.0"
   ```
3. 上記「A」の手順4（`API_TOKEN` 設定）および手順6（`getOrCreateSheet` の初回権限承認）をブラウザの GAS エディタで1回実行します。

> **DBのリセット方法**
> テストデータなどを全削除したい場合は、GAS エディタから **`resetSheet`** を選んで「▶ 実行」すると、1行目のヘッダーを残して2行目以降がすべて削除されます。

---

## 2. PCブラウザ拡張機能の導入（Chrome / Edge / Brave 等）

1. ブラウザのアドレスバーに `chrome://extensions/`（Edge は `edge://extensions/`）と入力して開きます。
2. **「デベロッパー モード」** を ON にします。
3. **「パッケージ化されていない拡張機能を読み込む」** をクリックし、`vocab-app/extension` フォルダを選択します。
4. 拡張機能アイコン（VocabFlow）をクリックし、手順1の **GAS ウェブアプリ URL** と **API トークン** を入力して **「保存」＞「接続テスト」** を押します。
5. 「接続成功！」と表示されれば完了です。英語ページで単語を選択すると翻訳・登録ポップアップが表示されます。

> **コードを更新したとき**
> `extension/` 配下を編集した場合は、拡張機能管理画面で VocabFlow の **更新ボタン（↻）** を押し、確認するWebページをリロードしてください。

---

## 3. フロントエンド公開（GitHub Pages）

1. GitHub で新しい **Public** リポジトリを作成します（例：`vocabflow`）。
   - ※PWA コード内に GAS URL・APIトークン・単語データは一切含まれないため Public で安全です。
2. `vocab-app/pwa/` の中身一式（`.nojekyll` を含む）を `main` ブランチへプッシュします：
   ```bash
   cd vocab-app/pwa
   git init
   git add .
   git commit -m "Initial commit: VocabFlow PWA"
   git branch -M main
   git remote add origin git@github.com:<YOUR_USERNAME>/<YOUR_REPO>.git
   git push -u origin main
   ```
3. リポジトリの **Settings ＞ Pages ＞ Build and deployment** で、Source を `Deploy from a branch`、Branch を **`main`**（`/ (root)`）にして **Save** を押します。
4. 1〜2分後に公開URL（`https://<YOUR_USERNAME>.github.io/<YOUR_REPO>/`）が有効になります。

---

## 4. iPhone への導入 ＆ 初期設定

1. iPhone の **Safari** で手順3の公開URLを開きます。
2. 画面下部の **共有ボタン（□↑）＞「ホーム画面に追加」** をタップします。
3. ホーム画面の **VocabFlow** アイコンから起動します。
4. 左上の **≡（ハンバーガーメニュー）＞「詳細設定」＞「GAS 接続設定」** に以下を入力して **「保存」** を押します：
   - **GAS ウェブアプリ URL**
   - **API トークン**
5. 最初の画面に戻り、右上の **↻（同期ボタン）**（または「詳細設定」＞「全件再取得」）を押せば完了です。

### iPhone 利用時のポイント
- **音声再生（ブラウザ標準TTS / `Samantha`）**：iOS の仕様上、本体側面の **消音（マナー）モード** が ON のときはスピーカーから音が出ません（イヤホン時は鳴ります）。スピーカー再生時は消音モードを解除してください。
- **アプリ更新時**：PWA を更新した直後に古い表示が残る場合は、アプリを一度タスクキルして開き直すと最新キャッシュに切り替わります。
