// Lightweight build-time SEO helper.
//
// We no longer prerender HTML with Puppeteer. The dynamic SEO meta tags
// (title, description, og:*, twitter:*, canonical, JSON-LD) are injected
// at request time by the `seo-html` Supabase Edge Function for crawler-
// facing routes (see vercel.json rewrites). That makes edits in the admin
// editor visible immediately, without a Vercel redeploy, and keeps the
// build fast and memory-light.
//
// This script just generates `dist/sitemap.xml` and `dist/robots.txt`
// using fresh data from Supabase.

import { writeFile } from "fs/promises";
import { readFileSync, existsSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(__dirname, "..", "dist");

function loadEnvFile(p) {
  if (!existsSync(p)) return;
  const content = readFileSync(p, "utf8");
  for (const line of content.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}
loadEnvFile(resolve(__dirname, "..", ".env"));
loadEnvFile(resolve(__dirname, "..", ".env.local"));

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SITE_URL = (process.env.VITE_SITE_URL || process.env.SITE_URL || "https://muebleloft.com").replace(/\/$/, "");

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.warn("[seo] Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY — writing minimal sitemap.");
}

async function gatherRoutes() {
  const buildNow = new Date().toISOString();
  const staticRoutes = [
    { path: "/", lastmod: buildNow, changefreq: "weekly", priority: "1.0" },
    { path: "/productos", lastmod: buildNow, changefreq: "daily", priority: "0.9" },
    { path: "/contacto", lastmod: buildNow, changefreq: "monthly", priority: "0.5" },
  ];

  if (!SUPABASE_URL || !SUPABASE_KEY) return staticRoutes;

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

  const [{ data: cats }, { data: products }] = await Promise.all([
    supabase.from("categories").select("slug, updated_at"),
    supabase.from("products").select("slug, updated_at").eq("active", true),
  ]);

  const catRoutes = (cats ?? []).map((c) => ({
    path: `/categoria/${c.slug}`,
    lastmod: c.updated_at ?? buildNow,
    changefreq: "weekly",
    priority: "0.7",
  }));
  const productRoutes = (products ?? []).map((p) => ({
    path: `/producto/${p.slug}`,
    lastmod: p.updated_at ?? buildNow,
    changefreq: "weekly",
    priority: "0.8",
  }));

  const seen = new Set();
  return [...staticRoutes, ...catRoutes, ...productRoutes].filter((r) => {
    if (seen.has(r.path)) return false;
    seen.add(r.path);
    return true;
  });
}

async function main() {
  const routes = await gatherRoutes();

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    routes
      .map((r) => {
        const loc = `${SITE_URL}${r.path === "/" ? "" : r.path}`;
        const lastmod = new Date(r.lastmod).toISOString();
        return (
          `  <url>\n` +
          `    <loc>${loc}</loc>\n` +
          `    <lastmod>${lastmod}</lastmod>\n` +
          `    <changefreq>${r.changefreq}</changefreq>\n` +
          `    <priority>${r.priority}</priority>\n` +
          `  </url>`
        );
      })
      .join("\n") +
    `\n</urlset>\n`;

  await writeFile(join(DIST, "sitemap.xml"), xml, "utf8");
  console.log(`[seo] sitemap.xml written (${routes.length} URLs)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
