// 診断結果の画像を Canvas で生成する。
// 個人名・売上金額・個別の回答内容は含めない（ステージ名と6つの能力点のみ）。

export interface ShareImageInput {
  appTitle: string;
  stage: number;
  stageName: string;
  totalStages: number;
  abilities: { name: string; score: number }[];
}

const FONT = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif';
const SANS = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif';

export async function renderShareImage(input: ShareImageInput): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas not supported");

  ctx.fillStyle = "#fff7fb";
  ctx.fillRect(0, 0, W, H);
  // 装飾：淡い円
  ctx.fillStyle = "#ffe3ee";
  ctx.beginPath();
  ctx.arc(W - 80, 120, 160, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ddf5ee";
  ctx.beginPath();
  ctx.arc(90, H - 90, 200, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = "center";
  ctx.fillStyle = "#5f5c55";
  ctx.font = `500 34px ${SANS}`;
  ctx.fillText(input.appTitle, W / 2, 110);

  // ステージ
  ctx.fillStyle = "#6a4fbf";
  ctx.font = `600 40px ${FONT}`;
  ctx.fillText(`STAGE ${input.stage}`, W / 2, 200);
  ctx.fillStyle = "#34332f";
  ctx.font = `600 72px ${FONT}`;
  ctx.fillText(input.stageName, W / 2, 290);
  // ステップ表示
  const stepW = 70;
  const gap = 12;
  const total = input.totalStages * stepW + (input.totalStages - 1) * gap;
  for (let i = 0; i < input.totalStages; i++) {
    ctx.fillStyle = i < input.stage ? "#b9a2ff" : "#f1ecfb";
    roundRect(ctx, W / 2 - total / 2 + i * (stepW + gap), 320, stepW, 14, 7);
    ctx.fill();
  }

  // レーダー
  const cx = W / 2;
  const cy = 740;
  const r = 235;
  const n = input.abilities.length;
  const at = (i: number, k: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k] as const;
  };
  ctx.strokeStyle = "#eadff5";
  ctx.lineWidth = 2;
  for (const k of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const [x, y] = at(i, k);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    if (k === 1) {
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }
    ctx.stroke();
  }
  ctx.beginPath();
  input.abilities.forEach((a, i) => {
    const [x, y] = at(i, Math.max(0, Math.min(100, a.score)) / 100);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(196,176,255,0.42)";
  ctx.fill();
  ctx.strokeStyle = "#6a4fbf";
  ctx.lineWidth = 5;
  ctx.stroke();

  input.abilities.forEach((a, i) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
    const x = cx + Math.cos(ang) * (r + 80);
    const y = cy + Math.sin(ang) * (r + 62);
    ctx.textAlign = Math.abs(Math.cos(ang)) < 0.2 ? "center" : Math.cos(ang) > 0 ? "left" : "right";
    const dx = ctx.textAlign === "left" ? -40 : ctx.textAlign === "right" ? 40 : 0;
    ctx.fillStyle = "#34332f";
    ctx.font = `600 32px ${SANS}`;
    ctx.fillText(a.name, x + dx, y);
    ctx.fillStyle = "#6a4fbf";
    ctx.font = `700 36px ${SANS}`;
    ctx.fillText(`${a.score}点`, x + dx, y + 44);
  });

  ctx.textAlign = "center";
  ctx.fillStyle = "#5f5c55";
  ctx.font = `400 26px ${SANS}`;
  ctx.fillText("※ 自己回答を整理した結果です。能力検査や収入予測ではありません。", W / 2, H - 70);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png"),
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
