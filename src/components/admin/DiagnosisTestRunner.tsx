"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { DiagnosisConfig } from "@/lib/diagnosis/types";
import type { PublicCourse } from "@/lib/types";
import { SAMPLES, runSuite, type Check, type Level, type SuiteResult } from "@/lib/diagnosis/testSuite";

const LEVEL_LABEL: Record<Level, string> = { ok: "正常", warn: "注意", error: "異常" };
const LEVEL_MARK: Record<Level, string> = { ok: "✓", warn: "!", error: "×" };
const LEVEL_STYLE: Record<Level, CSSProperties> = {
  ok: { background: "#e5ede6", color: "#2f5a3c" },
  warn: { background: "#fff3d6", color: "#7a5600" },
  error: { background: "#fdeeee", color: "#a23b32" },
};
const MOBILE = { width: 390, height: 844 };

function Badge({ level, children }: { level: Level; children?: ReactNode }) {
  return (
    <span style={{ ...LEVEL_STYLE[level], borderRadius: 999, padding: "2px 10px", fontWeight: 700, whiteSpace: "nowrap", display: "inline-block" }}>
      {LEVEL_MARK[level]} {children ?? LEVEL_LABEL[level]}
    </span>
  );
}

function worst(checks: Check[]): Level {
  return checks.some((c) => c.level === "error") ? "error" : checks.some((c) => c.level === "warn") ? "warn" : "ok";
}

function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: "8px 0", display: "grid", gap: 6 }}>
      {checks.map((c, i) => (
        <li key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          <Badge level={c.level} />
          <span>{c.message}</span>
        </li>
      ))}
    </ul>
  );
}

/** プレビュー画面をスマホの幅（390×844）で読み込み、表示を自動チェックする */
async function mobileCheck(host: HTMLElement, url: string, expectedName: string): Promise<Check[]> {
  const iframe = document.createElement("iframe");
  iframe.width = String(MOBILE.width);
  iframe.height = String(MOBILE.height);
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  iframe.style.cssText = `position:absolute;left:-10000px;top:0;width:${MOBILE.width}px;height:${MOBILE.height}px;border:0;`;
  host.appendChild(iframe);
  const checks: Check[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("読み込みが30秒以内に終わりませんでした")), 30000);
      iframe.onload = () => {
        const started = Date.now();
        const poll = () => {
          const doc = iframe.contentDocument;
          if (doc?.documentElement.dataset.previewReady === "1") {
            window.clearTimeout(timer);
            window.setTimeout(resolve, 400);
          } else if (Date.now() - started > 15000) {
            window.clearTimeout(timer);
            reject(new Error("プレビュー画面が表示されませんでした（ログイン切れ・サーバーエラーの可能性）"));
          } else window.setTimeout(poll, 150);
        };
        poll();
      };
      iframe.src = url;
    });
    const doc = iframe.contentDocument!;
    const win = iframe.contentWindow!;
    const w = doc.documentElement.clientWidth;
    const sw = doc.documentElement.scrollWidth;
    checks.push(
      sw > w + 1
        ? { level: "error", message: `横にはみ出しています（画面幅 ${w}px に対して内容 ${sw}px）` }
        : { level: "ok", message: `画面幅 ${w}px に収まっている（横スクロールなし）` },
    );
    const heading = doc.querySelector("#stage-name")?.textContent?.trim() ?? "";
    checks.push(
      heading && heading === expectedName
        ? { level: "ok", message: `ステージ名「${heading}」が表示されている` }
        : { level: "error", message: `ステージ名が正しく表示されていません（表示：「${heading || "なし"}」）` },
    );
    const circles = doc.querySelectorAll("svg.radar circle").length;
    checks.push(
      circles === 6
        ? { level: "ok", message: "レーダーチャート（6項目）が表示されている" }
        : { level: "error", message: `レーダーチャートの項目数が6ではありません（${circles}）` },
    );
    const bars = doc.querySelectorAll(".bars .bar-score").length;
    if (bars !== 6) checks.push({ level: "error", message: `能力の点数表示が6件ではありません（${bars}件）` });
    const texts = Array.from(doc.querySelectorAll<HTMLElement>("main p, main li, main a, main button, main dd, main dt"));
    const sizes = texts.filter((e) => e.offsetParent !== null && e.textContent?.trim()).map((e) => parseFloat(win.getComputedStyle(e).fontSize));
    const min = sizes.length ? Math.min(...sizes) : 0;
    checks.push(min >= 16 ? { level: "ok", message: `本文の最小文字サイズ ${min}px（16px以上）` } : { level: "warn", message: `16px未満の文字があります（最小 ${min}px）` });
    const small = Array.from(doc.querySelectorAll<HTMLElement>("main .btn")).filter((b) => b.offsetParent !== null && b.getBoundingClientRect().height < 44);
    checks.push(small.length ? { level: "warn", message: `押しにくい小さなボタンが ${small.length}個あります（高さ44px未満）` } : { level: "ok", message: "ボタンはすべて押しやすい大きさ（高さ44px以上）" });
    // 特集講座で価格を入力した欄と申込みボタン（[data-price-ok]）だけは、表示してよい金額として除外する
    const mainClone = doc.querySelector("main")?.cloneNode(true) as HTMLElement | undefined;
    const priceBoxes = mainClone ? mainClone.querySelectorAll("[data-price-ok]") : [];
    priceBoxes.forEach((el) => el.remove());
    const money = (mainClone?.textContent ?? "").match(/\d{1,3}(,\d{3})+円/g);
    checks.push(
      money
        ? { level: "error", message: `金額が表示されています：${money.join("、")}` }
        : {
            level: "ok",
            message: priceBoxes.length
              ? "特集講座の価格欄のほかに、金額は表示されていない"
              : "受講料などの金額は表示されていない",
          },
    );
  } catch (e) {
    checks.push({ level: "error", message: `スマホ表示テストを実行できませんでした：${(e as Error).message}` });
  } finally {
    iframe.remove();
  }
  return checks;
}

export function DiagnosisTestRunner({
  config,
  versionLabel,
  version,
  hasDraft,
  courses,
  publishedInstructors,
}: {
  config: DiagnosisConfig;
  versionLabel: string;
  version: "published" | "draft";
  hasDraft: boolean;
  courses: PublicCourse[];
  publishedInstructors: number;
}) {
  const [suite, setSuite] = useState<SuiteResult | null>(null);
  const [mobile, setMobile] = useState<Record<string, Check[] | "running">>({});
  const [running, setRunning] = useState(false);
  const [ranAt, setRanAt] = useState<string | null>(null);
  const [preview, setPreview] = useState<string>("s1");
  const [device, setDevice] = useState<"mobile" | "pc">("mobile");
  const host = useRef<HTMLDivElement>(null);
  const previewUrl = (id: string) => `/admin/preview?sample=${id}&v=${version}`;

  const run = async () => {
    setRunning(true);
    setMobile({});
    const s = runSuite(config, { courses, publishedInstructors });
    setSuite(s);
    for (const c of s.cases) {
      setMobile((m) => ({ ...m, [c.sample.id]: "running" }));
      const checks = await mobileCheck(host.current!, previewUrl(c.sample.id), c.stageName);
      setMobile((m) => ({ ...m, [c.sample.id]: checks }));
    }
    setRanAt(new Date().toLocaleString("ja-JP"));
    setRunning(false);
  };

  const mobileDone = suite ? suite.cases.every((c) => Array.isArray(mobile[c.sample.id])) : false;
  const allChecks: Check[] = suite
    ? [...suite.configChecks, ...suite.cases.flatMap((c) => c.checks), ...suite.extraChecks, ...Object.values(mobile).flatMap((m) => (Array.isArray(m) ? m : []))]
    : [];
  const count = (l: Level) => allChecks.filter((c) => c.level === l).length;

  return (
    <div>
      <div className="card card-soft">
        <div className="toolbar" style={{ margin: 0 }}>
          <span>
            テストする診断設定：<strong>{versionLabel}</strong>
          </span>
          {version === "published" && hasDraft && (
            <a className="btn btn-secondary" href="/admin/test?v=draft">
              下書きをテストする
            </a>
          )}
          {version === "draft" && (
            <a className="btn btn-secondary" href="/admin/test?v=published">
              公開中の設定をテストする
            </a>
          )}
        </div>
        <p className="muted" style={{ margin: "8px 0 0" }}>
          質問や判定基準を変更したときは、「診断の質問・判定」で下書き保存してから「下書きをテストする」で公開前に確認できます。公開後はこの画面で「テストを実行」を押すと、公開中の設定で再テストします。
        </p>
      </div>

      <div className="toolbar">
        <button type="button" className="btn btn-primary" onClick={run} disabled={running}>
          {running ? "テスト実行中…" : suite ? "もう一度テストを実行" : "テストを実行（5ステージ＋スマホ表示）"}
        </button>
        {ranAt && !running && <span className="muted">最終実行：{ranAt}</span>}
      </div>

      {suite && (
        <section className="card" aria-live="polite">
          <h2>テスト結果</h2>
          <div className="toolbar" style={{ marginTop: 0 }}>
            <Badge level="ok">正常 {count("ok")}件</Badge>
            <Badge level="warn">注意 {count("warn")}件</Badge>
            <Badge level="error">異常 {count("error")}件</Badge>
            {running && !mobileDone && <span className="muted">スマホ表示をテスト中です…</span>}
          </div>

          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>サンプル</th>
                  <th>想定</th>
                  <th>判定結果</th>
                  <th>採点・判定・講座</th>
                  <th>スマホ表示</th>
                  <th>おすすめ講座</th>
                </tr>
              </thead>
              <tbody>
                {suite.cases.map((c) => {
                  const m = mobile[c.sample.id];
                  return (
                    <tr key={c.sample.id}>
                      <td style={{ minWidth: 180 }}>
                        <strong>{c.sample.title}</strong>
                        <br />
                        <span className="muted">{c.sample.persona}</span>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>STAGE {c.sample.expectedStage}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {c.result ? `STAGE ${c.result.stage}` : "—"}
                        <br />
                        <span className="muted">{c.stageName}</span>
                      </td>
                      <td>
                        <Badge level={worst(c.checks)} />
                      </td>
                      <td>{m === undefined ? <span className="muted">未実行</span> : m === "running" ? <span className="muted">実行中…</span> : <Badge level={worst(m)} />}</td>
                      <td>{c.recommended.join("、") || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h3 style={{ marginTop: 20 }}>詳細</h3>
          <details className="box" open={suite.configChecks.some((c) => c.level !== "ok")}>
            <summary>
              診断設定のチェック <Badge level={worst(suite.configChecks)} />
            </summary>
            <CheckList checks={suite.configChecks} />
          </details>
          {suite.cases.map((c) => {
            const m = mobile[c.sample.id];
            const all = [...c.checks, ...(Array.isArray(m) ? m : [])];
            return (
              <details key={c.sample.id} className="box" open={all.some((x) => x.level === "error")}>
                <summary>
                  {c.sample.title}（{c.sample.persona}） <Badge level={worst(all)} />
                </summary>
                {c.result && (
                  <p className="muted" style={{ margin: "8px 0 0" }}>
                    能力点：{c.result.abilities.map((a) => `${a.name} ${a.score}点`).join("／")}
                  </p>
                )}
                <h4 style={{ margin: "12px 0 0" }}>採点・判定・おすすめ講座</h4>
                <CheckList checks={c.checks} />
                <h4 style={{ margin: "12px 0 0" }}>スマホ表示（{MOBILE.width}×{MOBILE.height}）</h4>
                {Array.isArray(m) ? <CheckList checks={m} /> : <p className="muted">{m === "running" ? "実行中…" : "未実行"}</p>}
                <button type="button" className="btn btn-secondary btn-inline" onClick={() => { setPreview(c.sample.id); document.getElementById("preview")?.scrollIntoView({ behavior: "smooth" }); }}>
                  この結果をプレビュー
                </button>
              </details>
            );
          })}
          <details className="box" open={suite.extraChecks.some((c) => c.level !== "ok")}>
            <summary>
              全体のチェック <Badge level={worst(suite.extraChecks)} />
            </summary>
            <CheckList checks={suite.extraChecks} />
          </details>
        </section>
      )}

      <section className="card" id="preview">
        <h2>診断結果のプレビュー</h2>
        <p className="muted">サンプル回答での実際の結果画面です。ボタンを押しても記録・移動はしません。</p>
        <div className="toolbar" role="group" aria-label="プレビューするステージ">
          {SAMPLES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`btn ${preview === s.id ? "btn-primary" : "btn-secondary"}`}
              aria-pressed={preview === s.id}
              onClick={() => setPreview(s.id)}
            >
              STAGE {s.expectedStage}
            </button>
          ))}
        </div>
        <div className="toolbar" role="group" aria-label="表示サイズ">
          <button type="button" className={`btn ${device === "mobile" ? "btn-primary" : "btn-secondary"}`} aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}>
            スマホ表示
          </button>
          <button type="button" className={`btn ${device === "pc" ? "btn-primary" : "btn-secondary"}`} aria-pressed={device === "pc"} onClick={() => setDevice("pc")}>
            PC表示
          </button>
          <a href={previewUrl(preview)} target="_blank" rel="noopener">
            新しいタブで開く
          </a>
        </div>
        <div style={{ display: "flex", justifyContent: "center", background: "#ece8df", borderRadius: 16, padding: device === "mobile" ? 16 : 8, overflow: "auto" }}>
          <iframe
            key={`${preview}-${device}`}
            src={previewUrl(preview)}
            title={`STAGE ${SAMPLES.find((s) => s.id === preview)?.expectedStage} の診断結果プレビュー`}
            style={{
              width: device === "mobile" ? MOBILE.width : "100%",
              height: device === "mobile" ? MOBILE.height : 900,
              border: device === "mobile" ? "10px solid #34332f" : "1px solid #ddd",
              borderRadius: device === "mobile" ? 36 : 8,
              background: "#fbf8f2",
            }}
          />
        </div>
      </section>
      <div ref={host} aria-hidden="true" style={{ position: "relative", height: 0, overflow: "hidden" }} />
    </div>
  );
}
