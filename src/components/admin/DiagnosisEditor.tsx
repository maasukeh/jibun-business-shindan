"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { AbilityKey, CompareOp, Condition, DiagnosisConfig, Question } from "@/lib/diagnosis/types";
import { DEFAULT_SCORE_FLOOR } from "@/lib/diagnosis/types";
import { diagnose, publishedQuestions } from "@/lib/diagnosis/engine";
import { validateConfig } from "@/lib/diagnosis/validateConfig";
import { adminFetch, Errors } from "./api";

const OPS: [CompareOp, string][] = [
  ["eq", "が次と等しい"],
  ["neq", "が次と等しくない"],
  ["in", "が次のいずれか"],
  ["not_in", "が次のいずれでもない"],
  ["gte", "が次以上"],
  ["lte", "が次以下"],
  ["gt", "が次より大きい"],
  ["lt", "が次より小さい"],
];

interface VersionInfo {
  id: number;
  version_no: number;
  status: string;
  note: string | null;
  created_by: string | null;
  published_at: string | null;
  created_at: string;
  config: DiagnosisConfig;
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

export function DiagnosisEditor({
  initial,
  hasDraft,
  publishedNo,
  versions,
}: {
  initial: DiagnosisConfig;
  hasDraft: boolean;
  publishedNo: number;
  versions: VersionInfo[];
}) {
  const router = useRouter();
  const [cfg, setCfg] = useState<DiagnosisConfig>(clone(initial));
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [json, setJson] = useState<string | null>(null);

  const mut = (fn: (c: DiagnosisConfig) => void) => {
    setCfg((c) => {
      const n = clone(c);
      fn(n);
      return n;
    });
    setDirty(true);
    setMsg(null);
  };
  const qIds = cfg.questions.map((q) => q.id);
  const qLabel = (id: string) => {
    const i = cfg.questions.findIndex((q) => q.id === id);
    return i >= 0 ? `${id.toUpperCase()}（${cfg.questions[i].text.slice(0, 18)}…）` : id;
  };
  const stageNos = cfg.stages.map((s) => s.stage);

  const save = async (): Promise<boolean> => {
    const prepared = clone(cfg);
    prepared.stages.forEach((s) => (s.actions = s.actions.map((a) => a.trim()).filter(Boolean)));
    const v = validateConfig(prepared);
    if (!v.ok) {
      setErrors(v.errors);
      return false;
    }
    setBusy(true);
    const r = await adminFetch("/api/admin/diagnosis", "PUT", { config: v.config, note });
    setBusy(false);
    setErrors(r.errors);
    if (r.ok) {
      setDirty(false);
      setMsg("下書きを保存しました。公開するまで診断には反映されません。");
      router.refresh();
    }
    return r.ok;
  };

  const publish = async () => {
    if (!window.confirm("下書きを公開しますか？\n公開すると新しい診断バージョンとして、これから診断する方に適用されます。過去の診断結果は変更されません。")) return;
    if (!(await save())) return;
    setBusy(true);
    const r = await adminFetch("/api/admin/diagnosis/publish", "POST");
    setBusy(false);
    setErrors(r.errors);
    if (r.ok) {
      setMsg("公開しました。");
      router.refresh();
    }
  };

  const discard = async () => {
    if (!window.confirm("下書きを破棄して、公開中の設定に戻しますか？")) return;
    const r = await adminFetch("/api/admin/diagnosis", "DELETE");
    if (r.ok) window.location.reload();
  };

  return (
    <div>
      <div className="card card-soft">
        <p style={{ margin: 0 }}>
          公開中：<strong>v{publishedNo}</strong>／編集中：<strong>{hasDraft ? "下書き（保存済み）" : "公開中の設定のコピー"}</strong>
          {dirty && <span className="status-off">（未保存の変更あり）</span>}
        </p>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          判定条件は「回答」や「能力点」と比較方法を選ぶだけの安全な形式です。プログラムを書く必要はありません。
        </p>
      </div>

      <RuleTester cfg={cfg} />

      <details className="box" open>
        <summary>1. 質問と選択肢・配点（{cfg.questions.length}問）</summary>
        {cfg.questions.map((q, qi) => (
          <QuestionEditor
            key={q.id}
            q={q}
            index={qi}
            total={cfg.questions.length}
            onChange={(fn) => mut((c) => fn(c.questions[qi]))}
            onMove={(d) =>
              mut((c) => {
                const [x] = c.questions.splice(qi, 1);
                c.questions.splice(qi + d, 0, x);
              })
            }
            onDelete={() => mut((c) => void c.questions.splice(qi, 1))}
          />
        ))}
        <button
          type="button"
          className="btn btn-secondary btn-inline"
          onClick={() =>
            mut((c) => {
              let n = c.questions.length + 1;
              while (c.questions.some((q) => q.id === `q${n}`)) n++;
              c.questions.push({
                id: `q${n}`,
                text: "新しい質問",
                published: false,
                options: [
                  { value: 0, label: "まだできていない", score: 0 },
                  { value: 1, label: "少し取り組んでいる", score: 1 },
                  { value: 2, label: "ある程度できている", score: 2 },
                  { value: 3, label: "だいたいできている", score: 3 },
                  { value: 4, label: "安定して実践できている", score: 4 },
                ],
              });
            })
          }
        >
          質問を追加（非公開で追加されます）
        </button>
      </details>

      <details className="box">
        <summary>2. 6つの能力と採点に使う質問</summary>
        <p className="muted">各能力の点数＝対象の質問の配点の合計 ÷ 最大点の合計 × 100（整数に丸め）</p>
        {cfg.abilities.map((a, ai) => (
          <div key={a.key} className="card">
            <div className="form-grid two">
              <div className="field">
                <label htmlFor={`ab-n-${a.key}`}>名称</label>
                <input id={`ab-n-${a.key}`} className="input" value={a.name} onChange={(e) => mut((c) => void (c.abilities[ai].name = e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor={`ab-d-${a.key}`}>説明</label>
                <input id={`ab-d-${a.key}`} className="input" value={a.description} onChange={(e) => mut((c) => void (c.abilities[ai].description = e.target.value))} />
              </div>
            </div>
            <fieldset style={{ border: 0, padding: 0, marginTop: 8 }}>
              <legend className="label">対象の質問</legend>
              {cfg.questions.filter((q) => q.published).map((q) => (
                <label key={q.id} className="check">
                  <input
                    type="checkbox"
                    checked={a.questionIds.includes(q.id)}
                    onChange={(e) =>
                      mut((c) => {
                        const ids = c.abilities[ai].questionIds;
                        c.abilities[ai].questionIds = e.target.checked ? [...ids, q.id] : ids.filter((x) => x !== q.id);
                      })
                    }
                  />
                  {q.id.toUpperCase()}
                </label>
              ))}
            </fieldset>
          </div>
        ))}
      </details>

      <details className="box">
        <summary>3. 成長ステージの判定ルール（上から順に適用）</summary>
        <p className="muted">
          ルールは上から順番に確認し、最初に条件を満たしたルールのステージになります。グループ同士は「すべて満たす」、グループ内は「すべて／いずれか」を選べます。
        </p>
        {cfg.rules.map((r, ri) => (
          <div key={ri} className="card">
            <div className="toolbar">
              <strong>ルール{ri + 1}</strong>
              <label>
                判定するステージ{" "}
                <select value={r.stage} onChange={(e) => mut((c) => void (c.rules[ri].stage = Number(e.target.value)))}>
                  {stageNos.map((s) => (
                    <option key={s} value={s}>
                      STAGE {s}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-ghost" disabled={ri === 0} onClick={() => mut((c) => void c.rules.splice(ri - 1, 0, c.rules.splice(ri, 1)[0]))}>
                ↑ 上へ
              </button>
              <button type="button" className="btn btn-ghost" disabled={ri === cfg.rules.length - 1} onClick={() => mut((c) => void c.rules.splice(ri + 1, 0, c.rules.splice(ri, 1)[0]))}>
                ↓ 下へ
              </button>
              <button type="button" className="btn btn-danger" onClick={() => mut((c) => void c.rules.splice(ri, 1))}>
                ルールを削除
              </button>
            </div>
            <div className="field">
              <label htmlFor={`rule-d-${ri}`}>説明（結果画面の「おすすめする理由」に表示）</label>
              <input id={`rule-d-${ri}`} className="input" value={r.description} onChange={(e) => mut((c) => void (c.rules[ri].description = e.target.value))} />
            </div>
            {r.groups.map((g, gi) => (
              <div key={gi} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 10, marginTop: 10 }}>
                <div className="toolbar">
                  <span>条件グループ{gi + 1}：</span>
                  <select value={g.mode} onChange={(e) => mut((c) => void (c.rules[ri].groups[gi].mode = e.target.value as "all" | "any"))}>
                    <option value="all">すべて満たす</option>
                    <option value="any">いずれかを満たす</option>
                  </select>
                  <button type="button" className="btn btn-danger" onClick={() => mut((c) => void c.rules[ri].groups.splice(gi, 1))}>
                    グループを削除
                  </button>
                </div>
                {g.conditions.map((cd, ci) => (
                  <ConditionRow
                    key={ci}
                    cond={cd}
                    qIds={qIds}
                    qLabel={qLabel}
                    abilities={cfg.abilities.map((a) => [a.key, a.name])}
                    onChange={(n) => mut((c) => void (c.rules[ri].groups[gi].conditions[ci] = n))}
                    onDelete={() => mut((c) => void c.rules[ri].groups[gi].conditions.splice(ci, 1))}
                  />
                ))}
                <button
                  type="button"
                  className="btn btn-secondary btn-inline"
                  onClick={() => mut((c) => void c.rules[ri].groups[gi].conditions.push({ type: "answer", questionId: qIds[0], op: "eq", value: 0 }))}
                >
                  条件を追加
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-secondary btn-inline" style={{ marginTop: 8 }} onClick={() => mut((c) => void c.rules[ri].groups.push({ mode: "all", conditions: [] }))}>
              条件グループを追加
            </button>
          </div>
        ))}
        <div className="toolbar">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              mut((c) => {
                let n = c.rules.length + 1;
                while (c.rules.some((r) => r.id === `rule${n}`)) n++;
                c.rules.push({ id: `rule${n}`, stage: stageNos[0], description: "新しいルールの説明", groups: [{ mode: "all", conditions: [] }] });
              })
            }
          >
            ルールを追加
          </button>
          <label>
            どのルールにも該当しない場合：{" "}
            <select value={cfg.fallbackStage} onChange={(e) => mut((c) => void (c.fallbackStage = Number(e.target.value)))}>
              {stageNos.map((s) => (
                <option key={s} value={s}>
                  STAGE {s}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>

      <details className="box">
        <summary>4. 各ステージの結果内容</summary>
        {cfg.stages.map((s, si) => (
          <div key={s.stage} className="card">
            <h3>STAGE {s.stage}</h3>
            <div className="form-grid two">
              <TextField label="ステージ名称" value={s.name} onChange={(v) => mut((c) => void (c.stages[si].name = v))} />
              <TextField label="補足表示（例：募集人数：5名限定）" value={s.extra ?? ""} onChange={(v) => mut((c) => void (c.stages[si].extra = v))} />
              <TextField label="メッセージ" area value={s.message} onChange={(v) => mut((c) => void (c.stages[si].message = v))} />
              <TextField
                label="次の行動（1行に1つ、最大5つ）"
                area
                value={s.actions.join("\n")}
                onChange={(v) => mut((c) => void (c.stages[si].actions = v.split("\n")))}
              />
              <TextField label="目標" area value={s.goal} onChange={(v) => mut((c) => void (c.stages[si].goal = v))} />
              <TextField label="注意書き（保証しない旨など）" area value={s.note ?? ""} onChange={(v) => mut((c) => void (c.stages[si].note = v))} />
            </div>
            <label className="check">
              <input type="checkbox" checked={s.showInstructors} onChange={(e) => mut((c) => void (c.stages[si].showInstructors = e.target.checked))} />
              結果画面から初級編インストラクター一覧へ案内する
            </label>
          </div>
        ))}
      </details>

      <details className="box">
        <summary>5. 点数ごとのコメント・強みの表示条件・最低点</summary>
        <div className="form-grid two">
          <NumField
            label="表示する点数の最低点（0〜50）"
            value={cfg.scoreFloor ?? DEFAULT_SCORE_FLOOR}
            onChange={(v) => mut((c) => void (c.scoreFloor = Math.min(50, v)))}
          />
        </div>
        <p className="muted">
          全部「まだできていない」を選んでも、この点数になります（例：20にすると、点数は20〜100点で表示）。
          判定ルール・下のコメント・強みの条件は、最低点を足す前の「達成度（0〜100）」で判定するため、最低点を変えてもステージ判定は変わりません。
        </p>
        {cfg.scoreBands.map((b, bi) => (
          <div key={bi} className="toolbar">
            <span style={{ minWidth: 90 }}>
              {b.min}〜{b.max}点
            </span>
            <input className="input" style={{ flex: 1 }} aria-label={`${b.min}〜${b.max}点のコメント`} value={b.comment} onChange={(e) => mut((c) => void (c.scoreBands[bi].comment = e.target.value))} />
          </div>
        ))}
        <div className="form-grid two">
          <NumField label="強みとして表示する最低点" value={cfg.strengthMinScore} onChange={(v) => mut((c) => void (c.strengthMinScore = v))} />
          <NumField label="強みの表示数（最大）" value={cfg.strengthCount} onChange={(v) => mut((c) => void (c.strengthCount = v))} />
          <NumField label="優先して育てたい力として表示する上限点" value={cfg.growthMaxScore} onChange={(v) => mut((c) => void (c.growthMaxScore = v))} />
          <NumField label="優先して育てたい力の表示数（最大）" value={cfg.growthCount} onChange={(v) => mut((c) => void (c.growthCount = v))} />
        </div>
        <p className="muted">同点の場合は、能力の並び順（自己理解力→商品設計力→集客力→セールス力→行動継続力→経営・仕組み化力）で判定します。</p>
      </details>

      <details className="box">
        <summary>6. 矛盾回答のチェック（結果画面で見直しを案内）</summary>
        {cfg.consistencyChecks.map((k, ki) => (
          <div key={k.id} className="card">
            <TextField label="表示メッセージ" value={k.message} onChange={(v) => mut((c) => void (c.consistencyChecks[ki].message = v))} />
            <p className="label" style={{ marginTop: 8 }}>次のすべてに当てはまる場合</p>
            {k.conditions.map((cd, ci) => (
              <ConditionRow
                key={ci}
                cond={cd}
                qIds={qIds}
                qLabel={qLabel}
                abilities={cfg.abilities.map((a) => [a.key, a.name])}
                onChange={(n) => mut((c) => void (c.consistencyChecks[ki].conditions[ci] = n))}
                onDelete={() => mut((c) => void c.consistencyChecks[ki].conditions.splice(ci, 1))}
              />
            ))}
            <div className="toolbar">
              <button type="button" className="btn btn-secondary" onClick={() => mut((c) => void c.consistencyChecks[ki].conditions.push({ type: "answer", questionId: qIds[0], op: "eq", value: 0 }))}>
                条件を追加
              </button>
              <label>
                見直し先の質問（カンマ区切り）{" "}
                <input
                  className="input"
                  style={{ width: 160 }}
                  value={k.questionIds.join(",")}
                  onChange={(e) => mut((c) => void (c.consistencyChecks[ki].questionIds = e.target.value.split(",").map((x) => x.trim()).filter(Boolean)))}
                />
              </label>
              <button type="button" className="btn btn-danger" onClick={() => mut((c) => void c.consistencyChecks.splice(ki, 1))}>
                削除
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-secondary btn-inline"
          onClick={() =>
            mut((c) => {
              let n = c.consistencyChecks.length + 1;
              while (c.consistencyChecks.some((k) => k.id === `check${n}`)) n++;
              c.consistencyChecks.push({ id: `check${n}`, message: "回答の組み合わせを確認してください。", conditions: [], questionIds: [] });
            })
          }
        >
          チェックを追加
        </button>
      </details>

      <details className="box">
        <summary>7. 上級者向け：設定をJSONで確認・読み込み</summary>
        <div className="toolbar">
          <button type="button" className="btn btn-secondary" onClick={() => setJson(JSON.stringify(cfg, null, 2))}>
            現在の設定を表示
          </button>
          {json !== null && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                try {
                  const parsed = JSON.parse(json);
                  const v = validateConfig(parsed);
                  if (!v.ok) return setErrors(v.errors);
                  setCfg(v.config);
                  setDirty(true);
                  setErrors([]);
                  setMsg("JSONを読み込みました（まだ保存されていません）");
                } catch {
                  setErrors(["JSONの形式が正しくありません"]);
                }
              }}
            >
              このJSONを読み込む
            </button>
          )}
        </div>
        {json !== null && <textarea aria-label="診断設定JSON" style={{ minHeight: 320, fontFamily: "monospace", fontSize: 14 }} value={json} onChange={(e) => setJson(e.target.value)} />}
      </details>

      <div className="card" style={{ position: "sticky", bottom: 8, zIndex: 5 }}>
        <div className="field">
          <label htmlFor="ver-note">変更メモ（任意）</label>
          <input id="ver-note" className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：STAGE 3 の判定条件を変更" />
        </div>
        <Errors errors={errors} />
        {msg && <p className="okmsg" role="status">{msg}</p>}
        <div className="toolbar">
          <button type="button" className="btn btn-secondary" onClick={save} disabled={busy}>
            下書き保存
          </button>
          <button type="button" className="btn btn-primary" onClick={publish} disabled={busy}>
            公開する（新しいバージョン）
          </button>
          {hasDraft && (
            <button type="button" className="btn btn-danger" onClick={discard} disabled={busy}>
              下書きを破棄
            </button>
          )}
        </div>
      </div>

      <section className="card">
        <h2>バージョン履歴</h2>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>版</th>
                <th>状態</th>
                <th>公開日時</th>
                <th>メモ</th>
                <th>更新者</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.id}>
                  <td>v{v.version_no}</td>
                  <td>{v.status === "published" ? "公開中" : v.status === "draft" ? "下書き" : "過去の版"}</td>
                  <td>{v.published_at ? new Date(v.published_at).toLocaleString("ja-JP") : "—"}</td>
                  <td>{v.note}</td>
                  <td>{v.created_by}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-inline"
                      onClick={() => {
                        if (dirty && !window.confirm("編集中の内容を破棄して、この版の設定を読み込みますか？")) return;
                        setCfg(clone(v.config));
                        setDirty(true);
                        setMsg(`v${v.version_no} の設定を読み込みました（下書き保存で反映）`);
                      }}
                    >
                      この版を編集に読み込む
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">過去の版で診断した結果は、その版の設定のまま保存されており、新しい設定によって変わることはありません。</p>
      </section>
    </div>
  );
}

function QuestionEditor({
  q,
  index,
  total,
  onChange,
  onMove,
  onDelete,
}: {
  q: Question;
  index: number;
  total: number;
  onChange: (fn: (q: Question) => void) => void;
  onMove: (d: number) => void;
  onDelete: () => void;
}) {
  return (
    <div className="card">
      <div className="toolbar">
        <strong>
          {index + 1}. {q.id.toUpperCase()}
        </strong>
        <label className="check">
          <input type="checkbox" checked={q.published} onChange={(e) => onChange((x) => void (x.published = e.target.checked))} />
          公開
        </label>
        <button type="button" className="btn btn-ghost" disabled={index === 0} onClick={() => onMove(-1)}>
          ↑
        </button>
        <button type="button" className="btn btn-ghost" disabled={index === total - 1} onClick={() => onMove(1)}>
          ↓
        </button>
        <button type="button" className="btn btn-danger" onClick={() => window.confirm(`${q.id.toUpperCase()} を削除しますか？`) && onDelete()}>
          削除
        </button>
      </div>
      <TextField label="質問文" value={q.text} onChange={(v) => onChange((x) => void (x.text = v))} />
      <TextField label="補足説明（任意）" value={q.help ?? ""} onChange={(v) => onChange((x) => void (x.help = v))} />
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="tbl">
          <thead>
            <tr>
              <th className="num">値</th>
              <th>選択肢の表示文</th>
              <th className="num">配点</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {q.options.map((o, oi) => (
              <tr key={oi}>
                <td className="num">{o.value}</td>
                <td>
                  <input className="input" aria-label={`選択肢${oi + 1}`} value={o.label} onChange={(e) => onChange((x) => void (x.options[oi].label = e.target.value))} />
                </td>
                <td className="num">
                  <input
                    className="input"
                    style={{ width: 80 }}
                    inputMode="decimal"
                    aria-label={`選択肢${oi + 1}の配点`}
                    value={o.score}
                    onChange={(e) => onChange((x) => void (x.options[oi].score = Number(e.target.value) || 0))}
                  />
                </td>
                <td>
                  <button type="button" className="btn btn-ghost btn-inline" onClick={() => onChange((x) => void x.options.splice(oi, 1))}>
                    削除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className="btn btn-secondary btn-inline"
        style={{ marginTop: 8 }}
        onClick={() => onChange((x) => void x.options.push({ value: Math.max(-1, ...x.options.map((o) => o.value)) + 1, label: "新しい選択肢", score: 0 }))}
      >
        選択肢を追加
      </button>
      <p className="muted" style={{ marginBottom: 0 }}>「値」は判定ルールで使う番号です（保存される回答の値）。</p>
    </div>
  );
}

function ConditionRow({
  cond,
  qIds,
  qLabel,
  abilities,
  onChange,
  onDelete,
}: {
  cond: Condition;
  qIds: string[];
  qLabel: (id: string) => string;
  abilities: [AbilityKey, string][];
  onChange: (c: Condition) => void;
  onDelete: () => void;
}) {
  const list = cond.op === "in" || cond.op === "not_in";
  const valueText = list ? (cond.values ?? []).join(",") : String(cond.value ?? "");
  const setOp = (op: CompareOp) => {
    const isList = op === "in" || op === "not_in";
    const base = { ...cond, op };
    if (isList) onChange({ ...base, values: cond.values ?? (cond.value !== undefined ? [cond.value] : []), value: undefined });
    else onChange({ ...base, value: cond.value ?? cond.values?.[0] ?? 0, values: undefined });
  };
  return (
    <div className="cond-row">
      <select
        aria-label="条件の種類"
        value={cond.type}
        onChange={(e) =>
          onChange(
            e.target.value === "answer"
              ? { type: "answer", questionId: qIds[0], op: cond.op, value: cond.value, values: cond.values }
              : { type: "ability", ability: abilities[0][0], op: cond.op, value: cond.value, values: cond.values },
          )
        }
      >
        <option value="answer">回答の値</option>
        <option value="ability">能力の点数</option>
      </select>
      {cond.type === "answer" ? (
        <select aria-label="質問" value={cond.questionId} onChange={(e) => onChange({ ...cond, questionId: e.target.value })}>
          {qIds.map((id) => (
            <option key={id} value={id}>
              {qLabel(id)}
            </option>
          ))}
        </select>
      ) : (
        <select aria-label="能力" value={cond.ability} onChange={(e) => onChange({ ...cond, ability: e.target.value as AbilityKey })}>
          {abilities.map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
      )}
      <select aria-label="比較方法" value={cond.op} onChange={(e) => setOp(e.target.value as CompareOp)}>
        {OPS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <input
        className="input"
        aria-label={list ? "値（カンマ区切り）" : "値"}
        placeholder={list ? "例：0,1" : "例：2"}
        defaultValue={valueText}
        key={`${cond.op}-${valueText}`}
        onBlur={(e) => {
          if (list) onChange({ ...cond, values: e.target.value.split(/[,、\s]+/).filter(Boolean).map(Number).filter((n) => !Number.isNaN(n)) });
          else onChange({ ...cond, value: Number(e.target.value) });
        }}
      />
      <button type="button" className="btn btn-ghost btn-inline" onClick={onDelete}>
        削除
      </button>
    </div>
  );
}

function TextField({ label, value, onChange, area }: { label: string; value: string; onChange: (v: string) => void; area?: boolean }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {area ? (
        <textarea id={id} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input" inputMode="numeric" value={value} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)} />
    </div>
  );
}

// 判定ルールのテスト：回答を選ぶと、編集中の設定での結果をその場で表示
function RuleTester({ cfg }: { cfg: DiagnosisConfig }) {
  const qs = publishedQuestions(cfg);
  const [ans, setAns] = useState<Record<string, number>>(() => Object.fromEntries(qs.map((q) => [q.id, q.options[0]?.value ?? 0])));
  const result = useMemo(() => {
    try {
      return diagnose(cfg, ans);
    } catch {
      return null;
    }
  }, [cfg, ans]);
  const stage = result ? cfg.stages.find((s) => s.stage === result.stage) : null;
  return (
    <details className="box">
      <summary>判定ルールのテスト（回答を選ぶと、編集中の設定で判定結果を確認できます）</summary>
      <div className="form-grid two" style={{ marginTop: 12 }}>
        {qs.map((q) => (
          <div key={q.id} className="field">
            <label htmlFor={`t-${q.id}`}>
              {q.id.toUpperCase()}. {q.text}
            </label>
            <select id={`t-${q.id}`} value={ans[q.id] ?? ""} onChange={(e) => setAns((a) => ({ ...a, [q.id]: Number(e.target.value) }))}>
              {q.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value}：{o.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {result && (
        <div className="card card-soft" role="status" style={{ marginTop: 12 }}>
          <p style={{ margin: 0 }}>
            判定結果：<strong>STAGE {result.stage} {stage?.name}</strong>（{result.matchedRuleId ? `適用ルール：${result.matchedRuleId}` : "どのルールにも該当せず既定のステージ"}）
          </p>
          <p style={{ margin: "4px 0" }}>{result.abilities.map((a) => `${a.name} ${a.score}点`).join("／")}</p>
          <p className="muted" style={{ margin: 0 }}>
            強み：{result.strengths.map((s) => s.name).join("・") || "なし"}／育てたい力：{result.growthAreas.map((s) => s.name).join("・") || "なし"}
            {result.inconsistencies.length > 0 && `／矛盾チェック：${result.inconsistencies.map((i) => i.id).join("・")}`}
          </p>
        </div>
      )}
    </details>
  );
}
