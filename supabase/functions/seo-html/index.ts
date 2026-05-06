// SEO HTML edge function.
//
// Vercel rewrites crawler/SEO-sensitive routes (e.g. /producto/:slug,
// /categoria/:slug) to this function. We:
//  1. Fetch the static `index.html` produced by `vite build` (served by Vercel
//     at the root of the site) — cached in memory.
//  2. Look up the matching product / category in Supabase by slug.
//  3. Inject <title>, <meta name="description">, canonical, og:* / twitter:*
//     and JSON-LD into the <head>.
//  4. Return the modified HTML so social crawlers and search engines see
//     fresh metadata immediately after the admin saves a change in the
//     product editor — no Vercel redeploy required.
//
// Real users see the same HTML and React hydrates on top normally.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://muebleloft.com").replace(/\/$/, "");
const SITE_NAME = "Mueble Loft";
const SITE_TAGLINE = "Salas y reposets para transformar tu hogar";
const DEFAULT_DESC =
  "Salas, sofás y reposets de diseño con envío a todo México. Calidad premium y pago seguro.";
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.jpg`;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY =
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
  Deno.env.get("SUPABASE_ANON_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// --- index.html cache (short, to avoid serving stale asset hashes after a
// Vercel redeploy). 30s is enough to absorb traffic bursts but small enough
// that a new deploy is picked up quickly.
let cachedIndex: { html: string; at: number } | null = null;
const INDEX_TTL_MS = 30 * 1000;

async function getIndexHtml(originHint: string): Promise<string> {
  if (cachedIndex && Date.now() - cachedIndex.at < INDEX_TTL_MS) {
    return cachedIndex.html;
  }
  // Try the canonical site first, fall back to the request origin (useful
  // for *.vercel.app preview deploys where SITE_URL doesn't match).
  // We append a cache-buster and force no-store so we never get an HTML that
  // references asset hashes from a previous deploy (which would 404).
  const candidates = [SITE_URL, originHint].filter(Boolean);
  for (const base of candidates) {
    try {
      const r = await fetch(`${base}/index.html?_=${Date.now()}`, {
        redirect: "follow",
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      });
      if (r.ok) {
        const html = await r.text();
        cachedIndex = { html, at: Date.now() };
        return html;
      }
    } catch (_) { /* try next */ }
  }
  // Last resort minimal shell so the function never 500s.
  return `<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>${SITE_NAME}</title></head><body><div id="root"></div></body></html>`;
}

// --- helpers ---
const esc = (s: string) =>
  s.replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const absoluteUrl = (pathOrUrl?: string | null) => {
  if (!pathOrUrl) return SITE_URL;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${SITE_URL}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
};

const stripTags = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

type Meta = {
  title: string;
  description: string;
  canonical: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogType: "website" | "product" | "article";
  jsonLd?: object[];
};

function buildHead(meta: Meta): string {
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<link rel="canonical" href="${esc(meta.canonical)}" />`,
    `<meta property="og:type" content="${meta.ogType}" />`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}" />`,
    `<meta property="og:locale" content="es_MX" />`,
    `<meta property="og:title" content="${esc(meta.ogTitle)}" />`,
    `<meta property="og:description" content="${esc(meta.ogDescription)}" />`,
    `<meta property="og:url" content="${esc(meta.canonical)}" />`,
    `<meta property="og:image" content="${esc(meta.ogImage)}" />`,
    `<meta property="og:image:secure_url" content="${esc(meta.ogImage)}" />`,
    `<meta property="og:image:alt" content="${esc(meta.ogTitle)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(meta.ogTitle)}" />`,
    `<meta name="twitter:description" content="${esc(meta.ogDescription)}" />`,
    `<meta name="twitter:image" content="${esc(meta.ogImage)}" />`,
  ];
  for (const ld of meta.jsonLd ?? []) {
    tags.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`);
  }
  return `<!-- seo-html injected -->\n    ${tags.join("\n    ")}\n    <!-- /seo-html -->`;
}

// Replace any existing <title>, description, canonical, og:*, twitter:*, ld+json
// inside <head>, then insert our injected block right before </head>.
function injectMeta(html: string, meta: Meta): string {
  let out = html
    .replace(/<title>[\s\S]*?<\/title>\s*/gi, "")
    .replace(/<meta\s+name=["']description["'][^>]*>\s*/gi, "")
    .replace(/<link\s+rel=["']canonical["'][^>]*>\s*/gi, "")
    .replace(/<meta\s+property=["']og:[^"']+["'][^>]*>\s*/gi, "")
    .replace(/<meta\s+name=["']twitter:[^"']+["'][^>]*>\s*/gi, "")
    .replace(/<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, "");

  const block = buildHead(meta);
  if (out.includes("</head>")) {
    out = out.replace("</head>", `${block}\n  </head>`);
  } else {
    out = `${block}\n${out}`;
  }
  return out;
}

// --- route → meta resolvers ---

async function metaForProduct(slug: string, canonical: string): Promise<Meta | null> {
  const { data: p } = await supabase
    .from("products")
    .select("id, name, slug, short_description, description, images, og_title, og_description, og_image, base_price, sale_price, active")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();
  if (!p) return null;

  const rawDesc =
    p.og_description?.trim() ||
    p.short_description?.trim() ||
    stripTags(p.description ?? "") ||
    DEFAULT_DESC;
  const desc = rawDesc.length > 160 ? rawDesc.slice(0, 157).replace(/\s+\S*$/, "") + "…" : rawDesc;
  const title = `${p.name} · ${SITE_NAME}`;
  const ogImage = absoluteUrl(p.og_image || p.images?.[0] || DEFAULT_OG_IMAGE);

  const price = Number(p.sale_price ?? p.base_price ?? 0);

  const productLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: stripTags(p.description ?? p.short_description ?? "").slice(0, 500),
    image: (p.images ?? []).map((u: string) => absoluteUrl(u)),
    sku: p.slug,
    brand: { "@type": "Brand", name: SITE_NAME },
    offers: {
      "@type": "Offer",
      url: canonical,
      priceCurrency: "MXN",
      price: price.toFixed(2),
      availability: "https://schema.org/InStock",
    },
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Productos", item: `${SITE_URL}/productos` },
      { "@type": "ListItem", position: 3, name: p.name, item: canonical },
    ],
  };

  // Cargar FAQs y construirlas como FAQPage para rich results en Google.
  const { data: faqs } = await supabase
    .from("product_faqs")
    .select("question, answer")
    .eq("product_id", p.id)
    .order("display_order", { ascending: true });

  const jsonLd: object[] = [productLd, breadcrumbLd];
  if (faqs && faqs.length > 0) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f: { question: string; answer: string }) => ({
        "@type": "Question",
        name: f.question,
        acceptedAnswer: { "@type": "Answer", text: f.answer },
      })),
    });
  }

  return {
    title,
    description: desc,
    canonical,
    ogTitle: p.og_title?.trim() || title,
    ogDescription: desc,
    ogImage,
    ogType: "product",
    jsonLd,
  };
}

async function metaForCategory(slug: string, canonical: string): Promise<Meta | null> {
  const { data: c } = await supabase
    .from("categories")
    .select("name, slug, description, image_url")
    .eq("slug", slug)
    .maybeSingle();
  if (!c) return null;

  let ogImage = c.image_url ? absoluteUrl(c.image_url) : "";
  if (!ogImage) {
    const { data: firstP } = await supabase
      .from("products")
      .select("images, product_categories!inner(category_id)")
      .eq("active", true)
      .eq("product_categories.category_id" as any, "")
      .limit(1);
    const url = (firstP?.[0] as any)?.images?.[0];
    ogImage = absoluteUrl(url || DEFAULT_OG_IMAGE);
  }

  const desc = (c.description?.trim() || `Descubre ${c.name} en ${SITE_NAME}. ${DEFAULT_DESC}`).slice(0, 300);
  const title = `${c.name} · ${SITE_NAME}`;

  return {
    title,
    description: desc,
    canonical,
    ogTitle: title,
    ogDescription: desc,
    ogImage,
    ogType: "website",
  };
}

function metaForStatic(path: string, canonical: string): Meta {
  const map: Record<string, { title: string; description?: string }> = {
    "/": { title: `${SITE_NAME} — ${SITE_TAGLINE}` },
    "/productos": { title: `Catálogo · ${SITE_NAME}`, description: "Explora todos nuestros muebles, salas y reposets." },
    "/salas": { title: `Salas · ${SITE_NAME}`, description: "Salas y sofás de diseño con envío a todo México." },
    "/reposets": { title: `Reposets · ${SITE_NAME}`, description: "Reposets reclinables de diseño y máximo confort." },
    "/contacto": { title: `Contacto · ${SITE_NAME}`, description: "Habla con nosotros. Asesoría sin compromiso." },
  };
  const m = map[path] ?? { title: `${SITE_NAME} — ${SITE_TAGLINE}` };
  const desc = m.description ?? DEFAULT_DESC;
  return {
    title: m.title,
    description: desc,
    canonical,
    ogTitle: m.title,
    ogDescription: desc,
    ogImage: DEFAULT_OG_IMAGE,
    ogType: "website",
  };
}

async function resolveMeta(path: string, canonical: string): Promise<Meta> {
  const productMatch = path.match(/^\/producto\/([^/?#]+)/);
  if (productMatch) {
    const m = await metaForProduct(decodeURIComponent(productMatch[1]), canonical);
    if (m) return m;
  }
  const catMatch = path.match(/^\/categoria\/([^/?#]+)/);
  if (catMatch) {
    const m = await metaForCategory(decodeURIComponent(catMatch[1]), canonical);
    if (m) return m;
  }
  return metaForStatic(path, canonical);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const url = new URL(req.url);
    // Vercel forwards the original path via x-forwarded-uri / x-matched-path
    // when rewriting, but in most setups req.url already carries it. Fall
    // back to query param `path` if explicitly provided.
    const forwardedPath =
      req.headers.get("x-original-path") ||
      url.searchParams.get("path") ||
      url.pathname.replace(/^\/functions\/v1\/seo-html/, "") ||
      "/";

    const path = forwardedPath.startsWith("/") ? forwardedPath : `/${forwardedPath}`;
    const canonical = `${SITE_URL}${path === "/" ? "" : path}`;

    const originHint = req.headers.get("x-forwarded-host")
      ? `https://${req.headers.get("x-forwarded-host")}`
      : url.origin;

    const [indexHtml, meta] = await Promise.all([
      getIndexHtml(originHint),
      resolveMeta(path, canonical),
    ]);

    const html = injectMeta(indexHtml, meta);

    return new Response(html, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        // Override the default Supabase Edge Functions CSP
        // (`default-src 'none'; sandbox`) which would block ALL scripts,
        // styles, images and fonts — leaving the page blank. We need a
        // permissive policy because this HTML is the real app shell.
        "Content-Security-Policy":
          "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; " +
          "script-src * data: blob: 'unsafe-inline' 'unsafe-eval'; " +
          "style-src * data: blob: 'unsafe-inline'; " +
          "img-src * data: blob:; font-src * data:; connect-src *; frame-src *;",
        // Short edge cache, longer SWR. Admin edits visible within ~1 min.
        "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
        Vary: "Accept-Encoding",
      },
    });
  } catch (err) {
    console.error("[seo-html] error:", err);
    return new Response("SEO renderer error", {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "text/plain" },
    });
  }
});
