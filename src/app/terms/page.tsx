import { PublicShell } from "@/components/PublicShell";
import { getSettings } from "@/lib/server/data";

export const metadata = { title: "ご利用にあたって" };

export default async function Terms() {
  const s = await getSettings();
  return (
    <PublicShell title={s.app_title} contactHref={s.contact_url ? "/r/contact/-" : null}>
      <h1>ご利用にあたって</h1>
      <div className="card prose">{s.terms || "現在準備中です。"}</div>
    </PublicShell>
  );
}
