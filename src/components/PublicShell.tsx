import type { ReactNode } from "react";
import { Sprout } from "./Sprout";

export function PublicShell({
  title,
  children,
  wide,
  contactHref,
  operator,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
  contactHref?: string | null;
  operator?: string | null;
}) {
  return (
    <div className="page theme-pastel">
      <header className="site-header">
        <a href="/">
          <Sprout size={28} />
          <span>{title}</span>
        </a>
      </header>
      <main id="main" className={`container${wide ? " container-wide" : ""}`}>
        {children}
      </main>
      <footer className="site-footer">
        <nav aria-label="フッター">
          <a href="/privacy">プライバシーポリシー</a>
          <a href="/terms">ご利用にあたって</a>
          {contactHref && <a href={contactHref}>お問い合わせ</a>}
        </nav>
        <p style={{ margin: 0 }}>© 株式会社日商平野{operator ? `　${operator}` : ""}</p>
      </footer>
    </div>
  );
}

export function ClosedNotice({ title }: { title: string }) {
  return (
    <PublicShell title={title}>
      <div className="card center">
        <Sprout size={64} />
        <h1 style={{ fontSize: "1.3rem" }}>ただいま準備中です</h1>
        <p>公開までしばらくお待ちください。</p>
      </div>
    </PublicShell>
  );
}
