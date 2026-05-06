import { Helmet } from "react-helmet-async";
import { SITE_NAME, SITE_TAGLINE, SITE_URL, absoluteUrl, type SEOProps } from "@/lib/seo";

export const SEO = ({
  title,
  description,
  image,
  path,
  ogTitle,
  ogDescription,
  ogImage,
  ogType = "website",
  jsonLd,
  noIndex = false,
}: SEOProps & { jsonLd?: object | object[]; noIndex?: boolean }) => {
  const fullTitle = title ? `${title} · ${SITE_NAME}` : `${SITE_NAME} — ${SITE_TAGLINE}`;
  const desc =
    description?.trim() ||
    "Salas, sofás y reposets de diseño con envío a todo México. Calidad premium y pago seguro.";

  // Always build absolute URLs against the canonical site domain — never against
  // window.location.origin, because during prerender that's localhost and crawlers
  // would receive bad URLs in og:url / canonical / og:image.
  const currentPath =
    path ?? (typeof window !== "undefined" ? window.location.pathname : "/");
  const url = absoluteUrl(currentPath);
  const img = absoluteUrl(image ?? "/og-image.jpg");

  const ogT = ogTitle?.trim() || fullTitle;
  const ogD = ogDescription?.trim() || desc;
  const ogI = absoluteUrl(ogImage?.trim() || img);

  const ldArray = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={desc} />
      {noIndex && <meta name="robots" content="noindex, nofollow" />}
      <link rel="canonical" href={url} />
      {/* Open Graph */}
      <meta property="og:type" content={ogType} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:locale" content="es_MX" />
      <meta property="og:title" content={ogT} />
      <meta property="og:description" content={ogD} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={ogI} />
      <meta property="og:image:secure_url" content={ogI} />
      <meta property="og:image:alt" content={ogT} />
      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={ogT} />
      <meta name="twitter:description" content={ogD} />
      <meta name="twitter:image" content={ogI} />
      {ldArray.map((ld, i) => (
        <script key={i} type="application/ld+json">{JSON.stringify(ld)}</script>
      ))}
    </Helmet>
  );
};
