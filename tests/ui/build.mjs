import { build } from "/opt/npm-tools/node_modules/esbuild/lib/main.js";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
mkdirSync("tests/ui/dist", { recursive: true });
await build({
  entryPoints: ["tests/ui/entry.tsx"],
  bundle: true,
  outfile: "tests/ui/dist/app.js",
  jsx: "automatic",
  format: "iife",
  define: { "process.env.NODE_ENV": '"production"' },
  nodePaths: ["/opt/npm-tools/node_modules"],
  alias: { "@": "./src", "next/navigation": "./tests/ui/next-shims.tsx", "next/link": "./tests/ui/next-shims.tsx" },
  logLevel: "warning",
});
copyFileSync("src/app/globals.css", "tests/ui/dist/globals.css");
writeFileSync("tests/ui/dist/index.html", `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="globals.css"></head><body><div class="page theme-pastel"><main class="container"><div id="root"></div></main></div><script src="app.js"></script></body></html>`);
console.log("built");
