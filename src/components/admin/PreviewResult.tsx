"use client";

import { useEffect, useRef, useState } from "react";
import type { Answers, DiagnosisConfig } from "@/lib/diagnosis/types";
import type { PublicCourse, PublicSettings } from "@/lib/types";
import { ResultView } from "../ResultView";

// 管理画面用の診断結果プレビュー。データベースへの記録・リンクのクリック計測は一切行わない。
export function PreviewResult({
  config,
  answers,
  courses,
  settings,
  label,
}: {
  config: DiagnosisConfig;
  answers: Answers;
  courses: PublicCourse[];
  settings: PublicSettings;
  label: string;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    document.documentElement.dataset.previewReady = "1";
  }, []);
  return (
    <div
      onClickCapture={(e) => {
        const el = (e.target as HTMLElement).closest("a,button");
        if (!el) return;
        const txt = el.textContent || "";
        // 画像保存はその場で動作確認できるよう許可。それ以外の遷移・記録は止める
        if (el.tagName === "BUTTON" && (txt.includes("画像を保存") || txt.includes("共有する"))) return;
        e.preventDefault();
        e.stopPropagation();
        setNote("プレビューのため、このボタンは動作しません（本番ではリンク先へ移動し、クリック数が記録されます）。");
        setTimeout(() => setNote(null), 4000);
      }}
    >
      <p className="notice" style={{ marginBottom: 16 }}>
        管理者プレビュー：{label}（この画面の操作はデータベースに記録されず、診断人数・集客データに含まれません）
      </p>
      <ResultView
        headingRef={headingRef}
        config={config}
        answers={answers}
        courses={courses}
        settings={settings}
        sessionId={null}
        onReview={() => setNote("プレビューのため、回答の見直しはできません。")}
        onRestart={() => setNote("プレビューのため、再診断はできません。")}
      />
      {note && (
        <div role="status" style={{ position: "fixed", left: 12, right: 12, bottom: 16, background: "#34332f", color: "#fff", borderRadius: 14, padding: "12px 16px", zIndex: 50 }}>
          {note}
        </div>
      )}
    </div>
  );
}
