// 管理画面用の軽量SVGグラフ（サーバー側で描画、数値も併記）

export function HBarList({ items, max, unit = "" }: { items: { label: string; value: number; note?: string }[]; max?: number; unit?: string }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="bars" style={{ gap: 10 }}>
      {items.map((i) => (
        <div key={i.label}>
          <div className="bar-head">
            <span>{i.label}</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>
              <strong>
                {i.value}
                {unit}
              </strong>
              {i.note ? <span className="muted">（{i.note}）</span> : null}
            </span>
          </div>
          <div className="bar-track" style={{ height: 10, backgroundImage: "none" }} aria-hidden="true">
            <div className="bar-fill" style={{ width: `${Math.min(100, (i.value / m) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TrendChart({ data }: { data: { label: string; a: number; b: number }[] }) {
  if (data.length === 0) return <p className="muted">この期間のデータはまだありません。</p>;
  const W = 720;
  const H = 220;
  const pad = { l: 36, r: 10, t: 12, b: 34 };
  const max = Math.max(1, ...data.map((d) => Math.max(d.a, d.b)));
  const bw = (W - pad.l - pad.r) / data.length;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const step = Math.ceil(data.length / 10);
  return (
    <figure style={{ margin: 0 }}>
      <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="診断開始数と完了数の推移">
        {[0, 0.5, 1].map((k) => (
          <g key={k}>
            <line x1={pad.l} x2={W - pad.r} y1={y(max * k)} y2={y(max * k)} stroke="#e4ddd1" />
            <text x={pad.l - 6} y={y(max * k) + 4} fontSize="12" textAnchor="end" fill="#5f5c55">
              {Math.round(max * k)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * bw;
          const w = Math.max(2, bw * 0.38);
          return (
            <g key={d.label}>
              <rect x={x + bw * 0.1} y={y(d.a)} width={w} height={H - pad.b - y(d.a)} fill="#d9c9b0">
                <title>{`${d.label} 開始 ${d.a}`}</title>
              </rect>
              <rect x={x + bw * 0.1 + w} y={y(d.b)} width={w} height={H - pad.b - y(d.b)} fill="#4b6a55">
                <title>{`${d.label} 完了 ${d.b}`}</title>
              </rect>
              {i % step === 0 && (
                <text x={x + bw / 2} y={H - 12} fontSize="11" textAnchor="middle" fill="#5f5c55">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="muted" style={{ display: "flex", gap: 16 }}>
        <span>
          <span aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, background: "#d9c9b0", marginRight: 4 }} />
          診断開始
        </span>
        <span>
          <span aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, background: "#4b6a55", marginRight: 4 }} />
          診断完了
        </span>
      </figcaption>
    </figure>
  );
}
