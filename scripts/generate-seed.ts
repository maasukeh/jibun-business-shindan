// 初期データSQL（supabase/seed.sql）を生成する。診断設定は src/lib/diagnosis/defaultConfig.ts と常に一致する。
// 実行: npm run seed:generate
import { writeFileSync } from "node:fs";
import { DEFAULT_CONFIG } from "../src/lib/diagnosis/defaultConfig";
import { validateConfig } from "../src/lib/diagnosis/validateConfig";

const v = validateConfig(DEFAULT_CONFIG);
if (!v.ok) throw new Error(v.errors.join("\n"));

const q = (s: string | null) => (s === null ? "null" : `'${s.replace(/'/g, "''")}'`);
const arr = (a: number[]) => `'{${a.join(",")}}'`;

const courses: {
  name: string; description: string | null; fee: string | null; owner: string | null;
  rec: number[]; rel: number[]; order: number; instructors?: boolean;
}[] = [
  {
    name: "やさしい自分ビジネスの教習所 初級編",
    description:
      "自分の好きなこと・経験・強みを仕事にするための第一歩を学ぶ講座です。2027年からは初級編インストラクターが担当します。インストラクターのプロフィールを比べて、ご自身で選ぶことができます。",
    // 講座案内には金額を出さず、インストラクターのプロフィール（受講料・体験会申込み）へつなぐ
    fee: null,
    owner: "初級編インストラクター",
    rec: [1], rel: [], order: 10, instructors: true,
  },
  {
    name: "あなたの経験を10万円の商品に変える実践講座",
    description:
      "受講生ご自身が、販売価格10万円の商品を完成させる講座です（10万円商品作成講座）。※「10万円」は完成させる商品の販売価格であり、講座の受講料ではありません。",
    fee: null, owner: "平野雅之", rec: [2], rel: [], order: 20,
  },
  {
    name: "ビジネスマインド中級編",
    description: "毎月15万円の安定売上を目指し、安定した売上を作るための行動を実践する講座です。",
    fee: null, owner: "平野雅之", rec: [3], rel: [], order: 30,
  },
  { name: "商人の学校", description: null, fee: null, owner: "平野雅之", rec: [3], rel: [4], order: 40 },
  {
    name: "30万円商品作成講座",
    description:
      "受講生ご自身が、販売価格30万円の商品と販売導線を完成させる講座です。※「30万円」は完成させる商品の販売価格であり、講座の受講料ではありません。",
    fee: null, owner: "平野雅之", rec: [4], rel: [], order: 50,
  },
  { name: "インストラクター養成", description: null, fee: null, owner: "平野雅之", rec: [], rel: [4], order: 60 },
  {
    name: "年収1,000万円を目指す経営者育成プロジェクト",
    description:
      "年収1,000万円を目指せる事業基盤づくりに取り組む、5名限定の経営者育成プロジェクトです。収入の達成を保証するものではありません。個別相談で現在の事業や適性を確認したうえでご案内します。",
    fee: null, owner: "平野雅之", rec: [5], rel: [], order: 70,
  },
];

const privacy = `株式会社日商平野（以下「当社」）は、「自分ビジネス成長ステージ診断」（以下「本診断」）における利用者情報を、以下のとおり取り扱います。

1. 取得する情報
（1）診断について
診断では、お名前・メールアドレス・電話番号などの個人を特定する情報は取得しません。取得するのは、診断の回答内容、診断結果（能力別の点数・成長ステージ）、診断の開始・完了日時、到達した質問番号、流入元（参照元サイトのドメイン、URLに含まれる広告計測用パラメータ）、端末の種類（スマートフォン／タブレット／パソコン）、診断結果画面のリンクのクリック記録です。これらは端末ごとに発行される匿名のIDで管理します。
（2）体験会のお申し込みについて
体験会にお申し込みいただく場合に限り、ご本人の同意のうえで、お名前、メールアドレス、電話番号、年代、お住まいの地域、LINE ID・Facebookのお名前（任意）、ご相談内容を取得します。ご本人が共有に同意した場合のみ、診断結果（成長ステージと6つの能力の点数）を添付します。また、体験会への参加状況やその後のご案内の記録を保存します。

2. 利用目的
・診断結果の表示
・診断内容や講座のご案内の改善、商品開発、事業改善のための統計的な分析
・体験会のご連絡・運営、およびその後の講座のご案内

3. 端末への保存
回答途中の内容は、再読み込みしても続きから再開できるよう、お使いのブラウザ内（ローカルストレージ）に保存します。「もう一度診断する」を押すと消去されます。

4. 第三者提供・共同利用
法令に基づく場合を除き、取得した情報を本人の同意なく第三者に提供しません。体験会のお申し込み情報は、当社と、お申し込み先の担当インストラクターが、上記の利用目的の範囲で利用します。

ご本人からの開示・訂正・削除のご依頼には、お問い合わせ窓口で対応します。

5. 外部サービス
データの保存にはクラウドサービス（Supabase）を利用します。広告効果の計測ツールを導入する場合は、本ページでその名称と送信される情報をお知らせします。

6. 保存期間
診断データは、当社が定める保存期間の経過後に削除します。

7. お問い合わせ
本ポリシーに関するお問い合わせは、本サイトのお問い合わせ窓口までご連絡ください。

制定日：（公開日を記入してください）`;

const terms = `1. 本診断は、ご自身の回答を整理するためのものであり、科学的に検証された能力検査や、売上・収入の予測ではありません。
2. 診断結果や表示される目標は取り組みの目安であり、売上・年収などの成果を保証するものではありません。
3. 本診断の利用は無料です。講座へのお申し込みは任意です。
4. 本診断の内容は予告なく変更・終了する場合があります。
5. 本診断の利用により生じた損害について、当社に故意または重過失がある場合を除き、当社は責任を負いません。`;

let sql = `-- 自動生成ファイル（scripts/generate-seed.ts）。手で編集しないでください。
-- 初期設定・診断バージョン1・初期講座データ。未確定のURL・受講料・講師情報は空欄です。

insert into app_settings (id, operator_name, operator_title, privacy_policy, terms)
values (1, '平野雅之', '株式会社日商平野 代表取締役／ゼロイチ起業サポーター', ${q(privacy)}, ${q(terms)})
on conflict (id) do nothing;

insert into diagnosis_versions (version_no, status, config, note, created_by, published_at)
select 1, 'published', ${q(JSON.stringify(v.config))}::jsonb, '初期設定（仕様書どおり）', 'seed', now()
where not exists (select 1 from diagnosis_versions);

`;
sql += `insert into courses (name, description, fee_text, owner_name, recommend_stages, related_stages, sort_order, links_to_instructors)
select * from (values
${courses
  .map((c) => `  (${q(c.name)}, ${q(c.description)}, ${q(c.fee)}, ${q(c.owner)}, ${arr(c.rec)}::int[], ${arr(c.rel)}::int[], ${c.order}, ${c.instructors ? "true" : "false"})`)
  .join(",\n")}
) as v(name, description, fee_text, owner_name, recommend_stages, related_stages, sort_order, links_to_instructors)
where not exists (select 1 from courses);
`;

writeFileSync(new URL("../supabase/seed.sql", import.meta.url), sql);
console.log("supabase/seed.sql を生成しました");
