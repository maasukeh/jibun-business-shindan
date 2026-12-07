import { requireAdminPage } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { InstructorsAdmin } from "@/components/admin/InstructorsAdmin";

export default async function InstructorsPage() {
  await requireAdminPage("/admin/instructors");
  const [items, d] = await Promise.all([
    db.select("instructors", "select=*&order=sort_order.asc,name.asc"),
    db.rpc<{ instructors: { id: string; line: number; trial: number }[] }>("admin_dashboard", {
      p_from: "2000-01-01T00:00:00Z",
      p_to: new Date(Date.now() + 60_000).toISOString(),
    }),
  ]);
  const clicks = Object.fromEntries(d.instructors.map((i) => [i.id, { line: i.line, trial: i.trial }]));
  return (
    <div>
      <h1>インストラクター管理</h1>
      <p className="muted">
        初級編インストラクターの情報です。実在する講師ご本人の確認を得た情報・写真のみを登録してください。公開中のインストラクターは、STAGE 1 の結果から進める一覧ページに表示されます。体験会の日程は「体験会・申込者」で登録します。インストラクターご本人に日程登録や結果入力をお願いする場合は、「管理者」画面で権限「インストラクター」のログインを発行してください。
      </p>
      <InstructorsAdmin items={items} clicks={clicks} />
    </div>
  );
}
