import { cp, mkdir, readFile, writeFile, rm, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { build } from "esbuild";
const staging = process.argv.includes("--staging");
const root = resolve(fileURLToPath(new URL("../..", import.meta.url))),
  cf = join(root, "cloudflare"),
  stage = join(root, ".cloudflare-build");
const manifest = JSON.parse(
  await readFile(join(cf, "migration/media-manifest.json"), "utf8"),
);
if (
  process.argv.includes("--release") &&
  manifest.assets.some((a) => a.required && !a.verified)
)
  throw Error("Release blocked: required media verification is pending.");
await rm(stage, { recursive: true, force: true });
await mkdir(stage, { recursive: true });
await cp(join(root, "src"), join(stage, "src"), { recursive: true });
await rm(join(stage, "src/app/studio"), { recursive: true, force: true });
await rm(join(stage, "src/app/api"), { recursive: true, force: true });
for (const name of ["postcss.config.mjs", "tsconfig.json"])
  await cp(join(root, name), join(stage, name));
const stageTs = JSON.parse(
  await readFile(join(stage, "tsconfig.json"), "utf8"),
);
stageTs.exclude = ["node_modules", "**/*.test.ts", "**/*.test.mjs"];
await writeFile(join(stage, "tsconfig.json"), JSON.stringify(stageTs));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
pkg.name = "wtrb-cloudflare-static-build";
await writeFile(join(stage, "package.json"), JSON.stringify(pkg));
const put = async (path, text) => {
  await mkdir(resolve(stage, path, ".."), { recursive: true });
  await writeFile(join(stage, path), text);
};
const modify = async (path, fn) =>
  put(path, fn(await readFile(join(stage, path), "utf8")));
const media = manifest.assets.filter((a) => a.available && a.approved);
const available = new Map(media.map((a) => [a.source, a]));
const url = (a) => a.route;
const rootMedia = { videos: {}, thumbnails: {} };
for (const a of media.filter((a) => a.slot)) {
  const key = a.slot ?? a.source.replace(/\.[^.]+$/, "");
  if (a.mime.startsWith("video/"))
    rootMedia.videos[key] = { src: url(a), type: a.mime };
  else rootMedia.thumbnails[key] = url(a);
}
await put(
  "src/lib/blob-media.ts",
  `export async function getBlobMedia() {return ${JSON.stringify(rootMedia)} as {videos:Record<string,import('@/types/media').MediaSource>;thumbnails:Record<string,string>};}\n`,
);
const catalogue = JSON.parse(
  await readFile(join(cf, "migration/public-projects.json"), "utf8"),
);
// Public records only. No credentials/private catalogue enters the static build.
await put(
  "src/lib/project-blob.ts",
  `import type { DiscoveredProject } from './project-discovery';\nconst records=${JSON.stringify(catalogue)} as DiscoveredProject[];\nexport async function getProjectCatalogue(){return {legacyOslo:!records.some(p=>p.manifest.slug==='oslo-before-the-winter'),projects:records};}\nexport async function getLiveManifest(slug:string){const p=records.find(p=>p.manifest.slug===slug);return p?{kind:'valid' as const,manifest:p.manifest,etag:undefined}:{kind:'missing' as const};}\nexport async function allowLegacyOslo(){return true;}\nexport async function getEditorialProject(_manifest: unknown){void _manifest;return {assets:${JSON.stringify(Object.fromEntries(media.filter((a) => a.destination.startsWith("portfolio/dear-evan-hansen-2026/") && !a.mime.startsWith("video/")).map((a) => [a.source.split("/").at(-1).split(".")[0], url(a)])))},videos:${JSON.stringify(Object.fromEntries(media.filter((a) => a.destination.startsWith("portfolio/dear-evan-hansen-2026/") && a.mime.startsWith("video/")).map((a) => [a.source.split("/").at(-1).split(".")[0], url(a)])))}};}\n`,
);
await modify("src/lib/public-projects.ts", (s) =>
  s
    .replace(
      '"vertical-01": `/api/project-media/${dearEvanHansenMediaSlug}/vertical-01.jpg`, "vertical-02": `/api/project-media/${dearEvanHansenMediaSlug}/vertical-02.jpg`, ',
      "",
    )
    .replace(
      '"vertical-01": `/api/project-media/${dearEvanHansenMediaSlug}/vertical-01.mp4`, "vertical-02": `/api/project-media/${dearEvanHansenMediaSlug}/vertical-02.mp4`, ',
      "",
    ),
);
await modify("src/app/work/[slug]/page.tsx", (s) =>
  s
    .replace(
      "import { getPublicProject }",
      "import { getPublicProjects, getPublicProject }",
    )
    .replace(
      'export const dynamic = "force-dynamic";',
      `export const dynamicParams = false;\nexport async function generateStaticParams(){return (await getPublicProjects()).map(p=>({slug:p.slug}));}`,
    ),
);
for (const name of [
  "src/app/page.tsx",
  "src/app/work/page.tsx",
  "src/app/sitemap.ts",
])
  await modify(name, (s) => s.replace("export const revalidate = 60;", ""));
for (const file of [
  "src/app/robots.ts",
  "src/app/sitemap.ts",
  "src/app/opengraph-image.tsx",
])
  await modify(file, (s) => s + '\nexport const dynamic = \"force-static\";\n');
await modify("src/content/photography.ts", (s) =>
  s.replace(
    /src: "\/api\/photography\/([^"\n]+)"/g,
    (_, name) =>
      "src: " +
      JSON.stringify(
        available.has("projects/photography/" + name)
          ? url(available.get("projects/photography/" + name))
          : null,
      ),
  ),
);
await put(
  "src/app/robots.ts",
  `import type { MetadataRoute } from 'next';
export const dynamic='force-static';
export default function robots():MetadataRoute.Robots{return {rules:{userAgent:'*',${staging ? "disallow:'/'" : "allow:'/',disallow:['/studio','/api/auth']"}},sitemap:'https://wtrbmedia.co.uk/sitemap.xml'};}
`,
);
const heroPoster = media.find((a) => a.destination === "hero/hero-poster.jpg");
if (heroPoster)
  await modify("src/content/portfolio.ts", (s) =>
    s.replace(
      "poster: null,",
      "poster: " + JSON.stringify(url(heroPoster)) + ",",
    ),
  );
// Licensed local font makes builds independent of Google's network/font endpoint.
await cp(
  join(cf, "assets/manrope-latin.woff2"),
  join(stage, "src/app/manrope-latin.woff2"),
);
await modify("src/app/layout.tsx", (s) =>
  s
    .replace(
      'import { Manrope } from "next/font/google";',
      'import localFont from "next/font/local";',
    )
    .replace(
      'Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" })',
      'localFont({ src: "./manrope-latin.woff2", variable: "--font-manrope", display: "swap", weight: "200 800" })',
    ),
);
await put(
  "next.config.mjs",
  `export default {output:'export',trailingSlash:false,images:{unoptimized:true},typescript:{ignoreBuildErrors:false}};\n`,
);
// Generate a bounded responsive srcset without enabling billed runtime image transformation.
await put(
  "src/lib/cloudflare-image-loader.ts",
  `'use client';\nexport default function loader({src,width}:{src:string;width:number}) {if(!src.startsWith('https://media.wtrbmedia.co.uk/'))return src;const variants=${JSON.stringify(manifest.variants ?? {})} as Record<string,Record<string,string>>;const choices=variants[src];if(!choices)return src;const key=Object.keys(choices).map(Number).sort((a,b)=>a-b).find(n=>n>=width)??Math.max(...Object.keys(choices).map(Number));return choices[String(key)]??src;}\n`,
);
// Keep gated images unoptimised; public images use only explicitly verified pre-generated variants.
await put(
  "next.config.mjs",
  `export default {output:'export',trailingSlash:false,images:{loader:'custom',loaderFile:'./src/lib/cloudflare-image-loader.ts'},typescript:{ignoreBuildErrors:false}};\n`,
);
await modify("src/components/media/hero-media.tsx", (s) =>
  s.replace(
    "if (reducedMotion.matches) {",
    "if (reducedMotion.matches || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) {",
  ),
);
await modify("src/components/ui/reveal.tsx", (s) =>
  s.replace(
    "className={className}",
    'className={["cloudflare-reveal", className].filter(Boolean).join(" ")}',
  ),
);
await modify(
  "src/app/globals.css",
  (s) =>
    s +
    "\n@media(prefers-reduced-motion:reduce){.cloudflare-reveal{opacity:1!important;transform:none!important}}\n",
);
const result = spawnSync(
  process.execPath,
  [join(root, "node_modules/next/dist/bin/next"), "build", "--webpack"],
  {
    cwd: stage,
    stdio: "inherit",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  },
);
if (result.status !== 0) process.exit(result.status ?? 1);
await mkdir(join(cf, "dist"), { recursive: true });
await rm(join(cf, "dist"), { recursive: true, force: true });
await cp(join(stage, "out"), join(cf, "dist"), { recursive: true });
const shims = join(cf, "studio/shims.tsx");
await build({
  entryPoints: [join(cf, "studio/main.tsx")],
  bundle: true,
  format: "esm",
  minify: true,
  outfile: join(cf, "dist/studio-client.js"),
  jsx: "automatic",
  alias: { "@": join(root, "src") },
  plugins: [
    {
      name: "studio-adapters",
      setup(b) {
        b.onResolve({ filter: /^next\/(link|image|navigation)$/ }, (args) => ({
          path: shims,
          namespace: args.path,
        }));
        b.onLoad({ filter: /.*/, namespace: "next/link" }, () => ({
          contents: `export {Link as default} from ${JSON.stringify(shims)};`,
          loader: "tsx",
          resolveDir: cf,
        }));
        b.onLoad({ filter: /.*/, namespace: "next/image" }, () => ({
          contents: `export {Image as default} from ${JSON.stringify(shims)};`,
          loader: "tsx",
          resolveDir: cf,
        }));
        b.onLoad({ filter: /.*/, namespace: "next/navigation" }, () => ({
          contents: `export {useRouter} from ${JSON.stringify(shims)};`,
          loader: "tsx",
          resolveDir: cf,
        }));
        b.onLoad({ filter: /media-library\.tsx$/ }, async (args) => ({
          contents: (await readFile(args.path, "utf8"))
            .replace(
              'from "@vercel/blob/client"',
              `from ${JSON.stringify(join(cf, "studio/upload.ts"))}`,
            )
            .replace('"Blob"', '"R2"')
            .replace(
              "const router = useRouter();",
              'const router = useRouter(); const [folder,setFolder] = useState(\"\");',
            )
            .replace(
              'access: \"private\", contentType: mime,',
              'projectSlug: folder, access: \"private\", contentType: mime,',
            )
            .replace(
              '<h2 id=\"studio-upload\">Upload media</h2>',
              '<h2 id=\"studio-upload\">Upload media</h2><label>Project storage slug<input required pattern=\"[a-z0-9]+(-[a-z0-9]+)*\" value={folder} onChange={e=>setFolder(e.target.value)} placeholder=\"oslo-2026\" /></label>',
            ),
          loader: "tsx",
          resolveDir: join(root, "src/components/studio"),
        }));
      },
    },
  ],
});
const css = (await readdir(join(cf, "dist/_next/static/css")))
  .filter((n) => n.endsWith(".css"))
  .map((n) => `<link rel="stylesheet" href="/_next/static/css/${n}">`)
  .join("");
await writeFile(
  join(cf, "dist/studio-shell.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>WtRB Media Studio</title>${css}<style>:root{--font-manrope:Manrope}body{font-family:Manrope,sans-serif}@font-face{font-family:Manrope;src:url('/manrope-latin.woff2') format('woff2');font-weight:200 800;font-display:swap}</style></head><body><div id="studio-root"></div><script type="module" src="/studio-client.js"></script></body></html>`,
);
await cp(
  join(cf, "assets/manrope-latin.woff2"),
  join(cf, "dist/manrope-latin.woff2"),
);
await writeFile(
  join(cf, "dist/_headers"),
  `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n${staging ? "  X-Robots-Tag: noindex, nofollow\n" : ""}  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Cache-Control: public, max-age=0, must-revalidate\n/_next/static/*\n  Cache-Control: public, max-age=31536000, immutable\n/studio-shell.html\n  Cache-Control: private, no-store\n  X-Robots-Tag: noindex, nofollow\n`,
);
await build({
  entryPoints: [join(cf, "worker/index.ts")],
  bundle: true,
  platform: "browser",
  format: "esm",
  external: ["node:crypto"],
  outfile: join(cf, "dist/worker-test.mjs"),
});
await rm(join(cf, "dist/worker-test.mjs")); // Runtime bundle is built separately by Wrangler, never a public asset.
console.log(
  "Cloudflare static build complete. Required media verification:",
  manifest.assets.filter((a) => a.required && !a.verified).length,
  "pending.",
);
