import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { getSettings } from "@/lib/server/data";
import { Analytics } from "@/components/Analytics";
import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    title: s.app_title,
    description: s.sub_copy,
    metadataBase: env.siteUrl ? new URL(env.siteUrl) : undefined,
    openGraph: { title: s.app_title, description: s.catch_copy, type: "website", locale: "ja_JP" },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fbf8f2",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const s = await getSettings();
  return (
    <html lang="ja">
      <head>
        <Analytics ga4Id={s.ga4_id} metaPixelId={s.meta_pixel_id} />
      </head>
      <body>{children}</body>
    </html>
  );
}
