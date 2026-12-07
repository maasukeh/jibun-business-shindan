import { build } from "/opt/npm-tools/node_modules/esbuild/lib/main.js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
mkdirSync("tests/ui/dist", { recursive: true });
const r = await build({
  entryPoints: ["tests/ui/demo.tsx"], bundle: true, write: false, jsx: "automatic", format: "iife", minify: true,
  define: { "process.env.NODE_ENV": '"production"' }, nodePaths: ["/opt/npm-tools/node_modules"],
  alias: { "@": "./src", "next/navigation": "./tests/ui/next-shims.tsx", "next/link": "./tests/ui/next-shims.tsx" },
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = readFileSync("src/app/globals.css", "utf8");
writeFileSync("/home/claude/demo.html", `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>自分ビジネス成長ステージ診断（お試し版）</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`);
console.log("demo", Math.round((js.length + css.length) / 1024), "KB");
