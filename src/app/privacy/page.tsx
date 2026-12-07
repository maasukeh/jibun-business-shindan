import { PublicShell } from "@/components/PublicShell";
import { getSettings } from "@/lib/server/data";

export const metadata = { title: "プライバシーポリシー" };

export default async function Privacy() {
  const s = await getSettings();
  return (
    <PublicShell title={s.app_title} contactHref={s.contact_url ? "/r/contact/-" : null}>
      <h1>プライバシーポリシー</h1>
      <div className="card prose">{s.privacy_policy || "現在準備中です。"}</div>
    </PublicShell>
  );
}
