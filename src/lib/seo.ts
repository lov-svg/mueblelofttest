export const SITE_NAME = "Mueble Loft";
export const SITE_TAGLINE = "Salas y reposets para transformar tu hogar";

/**
 * Canonical public URL of the site. Used to build absolute URLs for og:url,
 * og:image and canonical tags — these MUST be absolute and point to the real
 * domain (not localhost) so they work correctly when prerendered and consumed
 * by crawlers (Google, Facebook, WhatsApp, Twitter, etc).
 *
 * Override at build time with VITE_SITE_URL if the domain changes.
 */
export const SITE_URL = (
  (import.meta as any)?.env?.VITE_SITE_URL ?? "https://muebleloft.com"
).replace(/\/$/, "");

/** Make a relative path absolute against SITE_URL. Leaves absolute URLs as-is. */
export const absoluteUrl = (pathOrUrl?: string | null): string => {
  if (!pathOrUrl) return SITE_URL;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${SITE_URL}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
};

export type SEOProps = {
  title?: string;
  description?: string;
  image?: string;
  path?: string;
  /** Open Graph / Twitter overrides — fall back to title/description/image when not set */
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogType?: "website" | "product" | "article";
};
