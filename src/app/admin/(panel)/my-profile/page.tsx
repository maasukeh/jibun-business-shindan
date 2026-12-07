import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/server/auth";
import { db, enc } from "@/lib/server/db";
import { MyProfileAdmin } from "@/components/admin/MyProfileAdmin";
import { TIER_LABEL } from "@/lib/types";

export default async function MyProfilePage() {
  const admin = await requireAdminPage("/admin/my-profile", { allowInstructor: true });
  if (!admin.instructor_id) redirect("/admin/instructors");
  const [i] = await db.select<any>("instructors", `select=*&id=eq.${enc(admin.instructor_id)}`);
  if (!i) redirect("/admin/trials");
  return (
    <div>
      <h1>わたしのプロフィール</h1>
      <p className="muted">
        {i.name}さん（{TIER_LABEL[i.tier as "new" | "senior"]}）／公開：{i.is_published ? "公開中" : "非公開"}／募集：{i.recruiting === "open" ? "募集中" : "募集停止中"}
        <br />
        区分・受講料・公開状態・募集状況の変更は運営（平野さん）にご依頼ください。
      </p>
      <p><a href={`/instructors/${i.id}`} target="_blank" rel="noopener">公開中のプロフィールを見る</a></p>
      <div className="card">
        <MyProfileAdmin initial={i} />
      </div>
    </div>
  );
}
