import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

const rootDir = join(import.meta.dirname, "..");
const clientDir = join(rootDir, "dist", "client");
const assetsDir = join(clientDir, "assets");
const serverAssetsDir = join(rootDir, "dist", "server", "assets");

const files = readdirSync(assetsDir);
const cssFiles = files.filter((f) => f.endsWith(".css"));

let entryScripts = [];
let preloadScripts = [];
if (existsSync(serverAssetsDir)) {
  const manifestFile = readdirSync(serverAssetsDir).find((f) =>
    f.startsWith("_tanstack-start-manifest_"),
  );
  if (manifestFile) {
    const manifestSrc = readFileSync(join(serverAssetsDir, manifestFile), "utf8");
    const match = manifestSrc.match(/clientEntry:\s*"([^"]+)"/);
    if (match?.[1]) {
      entryScripts = [match[1]];
    }
    const preloadMatches = [...manifestSrc.matchAll(/preloads:\s*\[([^\]]+)\]/g)];
    const preloadSet = new Set();
    for (const m of preloadMatches) {
      for (const s of m[1].matchAll(/"([^"]+)"/g)) {
        if (!entryScripts.includes(s[1])) preloadSet.add(s[1]);
      }
    }
    preloadScripts = [...preloadSet];
  }
}

if (entryScripts.length === 0) {
  entryScripts = files.filter((f) => f.endsWith(".js")).map((f) => `/assets/${f}`);
}

const cssTags = cssFiles
  .map((f) => `    <link rel="stylesheet" href="/assets/${f}">`)
  .join("\n");
const preloadTags = preloadScripts
  .map((src) => `    <link rel="modulepreload" href="${src}">`)
  .join("\n");
const jsTags = entryScripts
  .map((src) => `    <script type="module" src="${src}"></script>`)
  .join("\n");

const headExtras = [cssTags, preloadTags].filter(Boolean).join("\n");

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#09090b" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <title>Safebox</title>
    <meta name="description" content="Local-only password manager. AES-256-GCM encrypted vault that runs entirely in your browser." />
    <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />
    <link rel="apple-touch-icon" href="/icon-192.png" />
    <link rel="manifest" href="/manifest.json" />
${headExtras}
  </head>
  <body style="background-color:#09090b;color:#f4f4f5">
    <div id="root"></div>
${jsTags}
  </body>
</html>
`;

writeFileSync(join(clientDir, "index.html"), html);
console.log("Generated dist/client/index.html with entry:", entryScripts.join(", "));
