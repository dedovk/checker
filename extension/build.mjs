import { build } from "esbuild";
import { copyFile, cp, mkdir, rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

await build({
  entryPoints: {
    "background/service-worker": "src/background/service-worker.ts",
    "content/content": "src/content/index.ts",
    "options/options": "src/options/options.ts",
    "popup/popup": "src/popup/popup.ts"
  },
  outdir: "dist",
  bundle: true,
  format: "iife",
  target: "chrome120",
  sourcemap: false,
  minify: false
});

await cp("manifest.json", "dist/manifest.json");
await cp("src/options/options.html", "dist/options.html");
await cp("src/popup/popup.html", "dist/popup.html");
await mkdir("dist/icons", { recursive: true });
await Promise.all(
  [16, 32, 48, 128].map((size) =>
    copyFile(`src/assets/icon-${size}.png`, `dist/icons/icon-${size}.png`)
  )
);
