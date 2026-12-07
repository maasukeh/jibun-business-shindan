import { DiagnosisApp } from "@/components/DiagnosisApp";
import { ClosedNotice, PublicShell } from "@/components/PublicShell";
import { getActiveVersion, getPublicCourses, getSettings, toPublicSettings } from "@/lib/server/data";

export default async function Home() {
  const [settings, version, courses] = await Promise.all([getSettings(), getActiveVersion(), getPublicCourses()]);
  if (!settings.is_public) return <ClosedNotice title={settings.app_title} />;
  const pub = toPublicSettings(settings);
  return (
    <PublicShell title={settings.app_title} contactHref={pub.has_contact ? "/r/contact/-" : null} operator={null}>
      <DiagnosisApp
        versionId={version.id}
        offline={version.offline}
        config={version.config}
        courses={courses}
        settings={pub}
      />
      {(settings.operator_name || settings.operator_profile) && (
        <section className="card" style={{ marginTop: 40 }} aria-labelledby="operator">
          <h2 className="section-title" id="operator" style={{ fontSize: "1.05rem" }}>
            運営者
          </h2>
          <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
            {settings.operator_photo_url && (
              // 管理者が登録した任意のURLの画像のため next/image ではなく img を使用
              // eslint-disable-next-line @next/next/no-img-element
              <img src={settings.operator_photo_url} alt={settings.operator_name ?? "運営者"} className="avatar" />
            )}
            <div>
              {settings.operator_name && <p style={{ margin: 0, fontWeight: 600 }}>{settings.operator_name}</p>}
              {settings.operator_title && <p className="muted small" style={{ margin: 0 }}>{settings.operator_title}</p>}
              {settings.operator_profile && <p className="prose small" style={{ marginTop: 8 }}>{settings.operator_profile}</p>}
            </div>
          </div>
        </section>
      )}
    </PublicShell>
  );
}
