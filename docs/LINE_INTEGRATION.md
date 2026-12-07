# 今後のLINE連携の手順（フェーズ3）

現在（フェーズ1・2）は、管理画面に登録した公式LINEのURLへ**案内するだけ**です。LINEのユーザー情報は一切取得しておらず、管理画面の「外部連携の状態」では LINE は「未接続」と表示されます。

フェーズ3は、必要な認証情報と運営者の承認が揃ってから、次の順番で段階的に有効化する設計です。

---

## ステップ1：準備（運営者の作業）

1. **LINE公式アカウント**（既存のもの）を LINE Developers の **Messaging API チャネル**と連携する。
   - LINE Developers コンソール → プロバイダー → Messaging API チャネル
   - 「チャネルID」「チャネルシークレット」「チャネルアクセストークン（長期）」を控える
2. 診断結果と LINE ユーザーを紐づける場合は、同じプロバイダーで **LINEログインチャネル**を作成し、「チャネルID」「チャネルシークレット」を控える。
   - コールバックURL：`https://（公開ドメイン）/api/line/callback`
3. プライバシーポリシーに、LINEで取得する情報（LINEユーザーID・表示名など）と利用目的、配信停止の方法を追記する。
4. Vercel の環境変数に登録（値が揃うまで連携機能は動きません）：

| 変数 | 内容 |
|---|---|
| `LINE_CHANNEL_ID` / `LINE_CHANNEL_SECRET` / `LINE_CHANNEL_ACCESS_TOKEN` | Messaging API |
| `LINE_LOGIN_CHANNEL_ID` / `LINE_LOGIN_CHANNEL_SECRET` | LINEログイン |

---

## ステップ2：本人同意のうえでの紐づけ（開発作業）

結果画面に「この結果をLINEで受け取る」ボタンを追加します（任意。押さなくても結果は見られる状態を維持）。

1. ボタンを押すと、同意文（「診断結果のステージと能力点をLINEアカウントに紐づけ、ステージに合わせたご案内をお送りします。いつでも解除できます」）を表示。
2. 同意した場合のみ LINEログイン（OAuth 2.0 / OpenID Connect、`state` と `nonce` を検証）へ遷移。
3. コールバックでIDトークンをサーバー側で検証し、LINEユーザーIDと診断セッションを紐づける。

追加するテーブルの例：

```sql
create table line_links (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references diagnosis_sessions(id) on delete cascade,
  line_user_id_hash text not null,      -- 保存は必要最小限（可能ならハッシュ化）
  consented_at timestamptz not null,
  revoked_at timestamptz
);
alter table line_links enable row level security;  -- これまでと同様、ポリシーなし＝サーバーのみ
```

既存の設計との接点：
- 診断セッションは本人の端末だけが持つトークンで保護されているため、紐づけ時もこのトークンで本人確認できます（`/api/diagnosis/complete` と同じ方式）。
- 認証情報は `src/lib/server/env.ts` の `integrationStatus()` で判定しており、未設定なら機能を出さない作りにしてください。

---

## ステップ3：ステージ別のメッセージ・動画配信

1. 管理画面に「配信設定」を追加し、ステージごとのメッセージ・動画URLを登録（`diagnosis_versions` と同様に下書き→承認→有効化の流れ）。
2. 配信は Messaging API の Push Message を、**管理者が有効化した場合のみ**実行。
3. Webhook（`/api/line/webhook`）で署名（`x-line-signature`）を必ず検証し、ブロック・友だち解除時は配信を停止。
4. LINE公式アカウントのメッセージ通数（料金プラン）に注意してください。

## ステップ4：予約・決済・成約の計測

- 予約システム・決済サービス（例：Stripe、予約サービスのWebhook）と正式に連携した場合のみ、予約数・成約数・売上を自動集計します。
- それまでは、管理画面「実績入力」に実数を入力してください（クリック数から推測しない方針を継続）。

---

## 注意事項

- 顧客への自動送信や広告出稿は、運営者が正式に設定・承認した段階でのみ有効化してください。
- LINEのチャネルシークレット・アクセストークンは環境変数でのみ管理し、Git やブラウザに出さないでください。
- 「LINEに登録すると結果が見られる」ような、登録を強制する導線は作らないでください。
