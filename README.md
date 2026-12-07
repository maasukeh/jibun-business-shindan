# 自分ビジネス成長ステージ診断

株式会社日商平野「自分ビジネス成長ステージ診断」の Web アプリです。
15の質問から、自分ビジネスの現在地（5段階の成長ステージ）と6つのビジネス能力を表示し、ステージに合った講座・初級編インストラクター・公式LINE・体験会予約へご案内します。

あわせて、**初級編インストラクターの体験会管理**を備えています。
- 利用者：インストラクターのプロフィールを見て、各インストラクターの体験会日程から申し込み（同意制。診断結果の共有は任意）
- インストラクター：専用ログインで、自分の体験会日程の登録、申込者の確認、参加状況・「どんな方か」・結果の入力
- 運営（平野さん）：全インストラクターの日程・申込者・結果を一元管理、CSV出力、インストラクターの追加

- 一般利用者用URL：`https://（公開ドメイン）/`
- 管理者用URL：`https://（公開ドメイン）/admin`
- 診断料金：無料／所要時間：目安3分／お名前などの個人情報は取得しません

> この診断は自己回答を整理するためのもので、科学的に検証された能力検査や収入予測ではありません。

---

## 1. 構成

| 項目 | 内容 |
|---|---|
| フレームワーク | Next.js（App Router）＋ TypeScript |
| データベース・認証 | Supabase（PostgreSQL・Auth・Storage） |
| 公開先 | Vercel（推奨） |
| グラフ | 依存ライブラリなしの自作SVG（レーダーチャート・横棒グラフ・推移グラフ） |
| スタイル | `src/app/globals.css` のデザインシステム（後述の理由で Tailwind は不使用） |
| 依存パッケージ | `next` `react` `react-dom` `server-only` のみ（Supabase へは fetch で直接接続） |

```
src/
  app/
    page.tsx                  … 診断（トップ→15問→結果）
    instructors/page.tsx      … 初級編インストラクター一覧
    instructors/[id]/page.tsx … インストラクターのプロフィールと体験会日程
    trial/[eventId]/page.tsx  … 体験会の申込フォーム
    privacy/ terms/           … プライバシーポリシー・ご利用にあたって
    r/[kind]/[id]/route.ts    … 計測付きリダイレクト（LINE・講座・予約などのクリック集計）
    api/diagnosis/*           … 診断の開始・進捗・完了（匿名）
    admin/login               … 管理者ログイン
    admin/(panel)/*           … 管理画面（ダッシュボード・体験会/申込者・質問/判定・講座・講師・データ・実績・設定・管理者）
    api/admin/*               … 管理API（サーバー側で認証・権限・入力検証）
  lib/diagnosis/              … 採点・ステージ判定・矛盾チェック・設定検証（公開画面と管理画面で共通）
  lib/server/                 … DB接続・認証・送信回数制限（サーバー専用）
supabase/
  migrations/0001_schema.sql  … テーブル・アクセス制御（RLS）
  migrations/0002_functions.sql … 集計・セッション・回数制限の関数
  migrations/0003_storage.sql … 写真用ストレージ
  migrations/0004_trials.sql  … 体験会の日程・申込・結果、インストラクター用ログイン
  seed.sql                    … 初期設定・診断v1・初期講座（scripts/generate-seed.ts で生成）
tests/                        … 単体・DB・API結合・ブラウザ（スマホ表示）テスト
docs/                         … 管理画面マニュアル・LINE連携手順・動作確認結果
```

### 仕様書からの変更点（理由つき）

1. **Tailwind CSS ではなく通常のCSS**：開発環境でパッケージを追加できなかったため、ビルド時の依存を増やさず、実際の表示をブラウザで検証できる方式にしました。色・余白・文字サイズは `globals.css` の変数で一元管理しています。後から Tailwind を導入しても既存画面には影響しません。
2. **質問・選択肢・判定ルールは「診断バージョン」ごとのスナップショットで保存**（`diagnosis_versions.config`）：仕様書の例にある `questions` / `question_options` / `diagnosis_rules` / `stage_results` を個別のテーブルにすると、編集時に過去の診断結果の根拠が変わってしまうため、バージョン単位で丸ごと保存し、公開済みバージョンはDBのトリガーで変更不可にしています。回答は `diagnosis_answers` に質問文・選択肢の表示文ごと記録します。

---

## 2. 公開手順

### 2-1. Supabase の準備（約15分）

1. https://supabase.com でプロジェクトを作成（リージョンは Tokyo 推奨）。
2. 左メニュー **SQL Editor** で次のファイルの内容を順番に貼り付けて実行：
   1. `supabase/migrations/0001_schema.sql`
   2. `supabase/migrations/0002_functions.sql`
   3. `supabase/migrations/0003_storage.sql`
   4. `supabase/migrations/0004_trials.sql`
   5. `supabase/seed.sql`
3. **Project Settings → API**（または API Keys）で次の値を控える：
   - Project URL → `SUPABASE_URL`
   - anon / publishable キー → `SUPABASE_ANON_KEY`
   - service_role / secret キー → `SUPABASE_SERVICE_ROLE_KEY`（**絶対に公開しない**）

### 2-2. 初期管理者の設定

1. Supabase の **Authentication → Users → Add user → Create new user** で、メールアドレスとパスワード（12文字以上推奨）を入力し、「Auto Confirm User」をオンにして作成。
2. **SQL Editor** で次を実行（メールアドレスは小文字で）：

   ```sql
   insert into admin_users (email, display_name, role)
   values ('hirano@example.jp', '平野雅之', 'owner');
   ```

3. 公開後 `/admin/login` からログイン。2人目以降の管理者は、管理画面「管理者」から追加できます（オーナーのみ）。
4. インストラクターのログインは、①「インストラクター」画面で登録 →②「管理者」画面で権限「インストラクター」を選び、対象のインストラクター・メールアドレス・初期パスワードを入力して発行します。

> パスワードを忘れた場合は、Supabase の Authentication 画面でパスワードを再設定してください（アプリ内の再設定メール機能は未実装）。

### 2-3. Vercel へのデプロイ（約10分）

1. このフォルダを GitHub のリポジトリにアップロード（`.env.local` は含めない。`.gitignore` 済み）。
2. https://vercel.com で **Add New → Project** からリポジトリを選択（Framework は自動で Next.js）。
3. **Environment Variables** に次を登録（2-4参照）して **Deploy**。
4. 表示されたURL（例：`https://jibun-business-shindan.vercel.app`）が一般利用者用URL、`/admin` が管理者用URLです。独自ドメインは Vercel の **Settings → Domains** で設定できます。
5. デプロイ後、`NEXT_PUBLIC_SITE_URL` に公開URLを設定して再デプロイ（SNSでの共有表示に使用）。

### 2-4. 環境変数

`.env.example` をコピーして `.env.local`（ローカル）／Vercel の環境変数に設定します。

| 変数 | 必須 | 内容 |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | 推奨 | 公開URL（末尾スラッシュなし） |
| `SUPABASE_URL` | 必須 | Supabase の Project URL |
| `SUPABASE_ANON_KEY` | 必須 | anon / publishable キー（管理者ログインに使用。サーバー側でのみ参照） |
| `SUPABASE_SERVICE_ROLE_KEY` | 必須 | service_role / secret キー（サーバー専用） |
| `APP_SECRET` | 必須 | 32文字以上のランダム文字列（`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`） |
| `LINE_*` | 任意 | フェーズ3用。未設定の間は「未接続」と表示され、連携機能は動作しません |

環境変数が未設定でも診断自体は初期設定で動作しますが、結果は保存されず、管理画面にはログインできません。

### 2-5. ローカルでの起動

```bash
npm install
cp .env.example .env.local   # 値を入力
npm run dev                  # http://localhost:3000
npm run build && npm start   # 本番ビルドの確認
```

---

## 3. 動作確認

詳細は [docs/TEST_REPORT.md](docs/TEST_REPORT.md)。

| テスト | コマンド | 結果 |
|---|---|---|
| 診断ロジック・入力検証（単体） | `npm test` | 28件 成功 |
| DB・アクセス制御・集計関数（実PostgreSQL 16） | `npm run test:db` | 10項目 成功 |
| 公開API結合（開始→進捗→完了→リダイレクト計測→回数制限） | `npm run test:integration` | 5件 成功 |
| 管理API結合（認証・権限・CSRF・講座・設定・バージョン公開・CSV・削除） | 同上 | 14件 成功 |
| 体験会結合（申込・定員・同意・講師ログインの権限分離・結果入力・CSV） | 同上 | 6件 成功 |
| ブラウザ（iPhone 13 表示・PC表示） | `tests/ui/*.mjs`（Playwright） | 公開画面19項目・管理画面7項目・体験会の通し操作8項目 成功 |
| 型チェック | `npm run typecheck` | 成功（簡易型定義で実施） |
| 本番ビルド `next build` | `npm run build` | **未実施**（開発環境でパッケージを取得できなかったため。公開前に実施してください） |

---

## 4. 未実装・未接続・未確認の部分

| 区分 | 内容 |
|---|---|
| 未確認 | `next build` による本番ビルド、Vercel・Supabase 実環境での動作（アカウント・認証情報が必要なため）。手順2のとおり実施してください |
| 未確認 | Supabase Storage への写真アップロード（コードとテスト用モックは用意済み。実環境で1枚アップロードして確認してください） |
| 未生成 | `package-lock.json`（初回 `npm install` で生成されます。生成後にコミットしてください） |
| 未接続 | LINE Messaging API・LINEログイン・メッセージ配信・予約・決済連携（フェーズ3。[docs/LINE_INTEGRATION.md](docs/LINE_INTEGRATION.md)） |
| 未登録 | 公式LINE・予約・講座詳細・申込みのURL、受講料（初級編以外）、インストラクター11名の情報、運営者プロフィール・写真。存在しないURLや講師情報は作成していないため、管理画面から登録するまでボタン・一覧は表示されません |
| 要確認 | 初期のプライバシーポリシー・利用規約は下書きです。制定日・問い合わせ先・計測ツール導入時の記載を確認してください |
| 未実装 | 管理者パスワードの再設定メール（Supabase の画面で再設定） |
| 未実装 | 体験会申込時のメール通知（ご要望どおり管理画面で確認する方式。必要になればメール送信サービスを契約して追加できます） |
| 未確認 | Next.js のサーバー画面（管理画面の一覧ページなど）そのものの描画。部品とAPIは検証済み。公開後に一通り操作して確認してください |
