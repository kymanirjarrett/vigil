// Runs after `vite build` and the SSR build of src/entry-server.jsx.
// dist/index.html: the landing page rendered to HTML, so crawlers that don't run
//   JavaScript see the content; the client hydrates it.
// dist/app.html: the empty SPA shell, served for every other route (vercel.json).
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { render } from "../dist-ssr/entry-server.js";

const template = readFileSync("dist/index.html", "utf8");
const ROOT = '<div id="root"></div>';
const SEO = /<!-- seo:start -->[\s\S]*<!-- seo:end -->/;
if (!template.includes(ROOT) || !SEO.test(template)) throw new Error("index.html markers not found");

writeFileSync("dist/index.html", template.replace(ROOT, `<div id="root">${render()}</div>`));
writeFileSync(
  "dist/app.html",
  template.replace(SEO, '<title>Vigil</title>\n    <meta name="robots" content="noindex" />'),
);
rmSync("dist-ssr", { recursive: true, force: true });
console.log("prerendered dist/index.html, wrote dist/app.html");
