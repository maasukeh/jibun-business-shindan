// 依存ライブラリなしのSVGレーダーチャート（色だけに頼らず、各頂点に点数を数字で表示）

export interface RadarItem {
  label: string;
  value: number; // 0-100
}

export function radarPoints(items: RadarItem[], cx: number, cy: number, r: number, scale = 1) {
  const n = items.length;
  return items.map((it, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
    const v = (Math.max(0, Math.min(100, it.value)) / 100) * r * scale;
    return { x: cx + Math.cos(angle) * v, y: cy + Math.sin(angle) * v, angle };
  });
}

export function RadarChart({ items, title = "6つの能力のバランス" }: { items: RadarItem[]; title?: string }) {
  const width = 384;
  const size = 330;
  const cx = width / 2;
  const cy = size / 2 + 6;
  const r = 108;
  const n = items.length;
  const ring = (level: number) =>
    Array.from({ length: n }, (_, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
      return `${cx + Math.cos(a) * r * level},${cy + Math.sin(a) * r * level}`;
    }).join(" ");
  const pts = radarPoints(items, cx, cy, r);
  const summary = items.map((i) => `${i.label} ${i.value}点`).join("、");

  return (
    <svg className="radar" viewBox={`0 0 ${width} ${size + 8}`} role="img" aria-label={`${title}：${summary}`}>
      <title>{`${title}：${summary}`}</title>
      {[0.25, 0.5, 0.75, 1].map((l) => (
        <polygon key={l} points={ring(l)} fill={l === 1 ? "#fffbfd" : "none"} stroke="#eadff5" strokeWidth={1} />
      ))}
      {Array.from({ length: n }, (_, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
        return <line key={i} x1={cx} y1={cy} x2={cx + Math.cos(a) * r} y2={cy + Math.sin(a) * r} stroke="#eadff5" />;
      })}
      <polygon
        points={pts.map((p) => `${p.x},${p.y}`).join(" ")}
        fill="rgba(196,176,255,0.38)"
        stroke="#8a6ad8"
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={5} fill="#f08cb3" stroke="#fff" strokeWidth={1.5} />
      ))}
      {items.map((it, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
        const lx = cx + Math.cos(a) * (r + 26);
        const ly = cy + Math.sin(a) * (r + 30);
        const anchor = Math.abs(Math.cos(a)) < 0.2 ? "middle" : Math.cos(a) > 0 ? "start" : "end";
        const dx = anchor === "start" ? -8 : anchor === "end" ? 8 : 0;
        // 長い名称は「・」で2行に分ける（スマホでも読める文字サイズを保つため）
        const lines = it.label.length > 5 && it.label.includes("・") ? [it.label.split("・")[0] + "・", it.label.split("・").slice(1).join("・")] : [it.label];
        const top = ly - 2 - (lines.length - 1) * 9;
        return (
          <g key={it.label} aria-hidden="true">
            {lines.map((ln, k) => (
              <text key={k} x={lx + dx} y={top + k * 18} textAnchor={anchor} fontSize="16" fill="#34332f" fontWeight={600}>
                {ln}
              </text>
            ))}
            <text x={lx + dx} y={top + (lines.length - 1) * 18 + 19} textAnchor={anchor} fontSize="16" fill="#6a4fbf" fontWeight={700}>
              {it.value}点
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function AbilityBars({ items }: { items: { name: string; score: number; description: string; comment: string }[] }) {
  return (
    <div className="bars">
      {items.map((a) => (
        <div key={a.name}>
          <div className="bar-head">
            <span className="bar-name">{a.name}</span>
            <span className="bar-score">
              {a.score}
              <span className="small">点 / 100</span>
            </span>
          </div>
          <div
            className="bar-track"
            role="progressbar"
            aria-label={a.name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={a.score}
          >
            <div className="bar-fill" style={{ width: `${a.score}%` }} />
          </div>
          <p className="bar-comment">{a.comment}</p>
          <p className="bar-desc">{a.description}</p>
        </div>
      ))}
    </div>
  );
}
