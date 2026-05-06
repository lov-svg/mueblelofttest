import { Outlet, useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";
import { cn } from "@/lib/utils";
import { SITE_URL, SITE_NAME } from "@/lib/seo";

// Datos estructurados globales (LocalBusiness + WebSite). Se inyectan en TODAS
// las páginas vía <Helmet> para que Google entienda mejor la marca, habilite
// el sitelinks search box y reconozca la organización.
const ORG_LD = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  name: SITE_NAME,
  description: "Salas, sofás y reposets reclinables de diseño en México.",
  url: SITE_URL,
  telephone: "+523316233838",
  image: `${SITE_URL}/og-image.jpg`,
  priceRange: "$$",
  address: {
    "@type": "PostalAddress",
    streetAddress: "Maria Benites 526",
    addressLocality: "Guadalajara",
    addressRegion: "Jalisco",
    addressCountry: "MX",
  },
  sameAs: [
    "https://www.instagram.com/muebleloft",
    "https://www.facebook.com/Mobanetmuebles/?locale=es_LA",
  ],
};

const WEBSITE_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: SITE_URL,
  inLanguage: "es-MX",
  potentialAction: {
    "@type": "SearchAction",
    target: `${SITE_URL}/productos?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
};

export const Layout = () => {
  const location = useLocation();
  const isHome = location.pathname === "/";
  return (
    <div className="flex min-h-screen flex-col">
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(ORG_LD)}</script>
        <script type="application/ld+json">{JSON.stringify(WEBSITE_LD)}</script>
      </Helmet>
      <Navbar />
      <main className={cn("flex-1", !isHome && "pt-16 md:pt-20")}>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};
