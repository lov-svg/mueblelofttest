import { Link } from "react-router-dom";
import { ArrowRight, Truck, ShieldCheck, CreditCard, Headphones } from "lucide-react";
import { useEffect, useState } from "react";
import heroImg from "@/assets/hero-living-room-new.png";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ProductCard, type ProductCardData } from "@/components/storefront/ProductCard";
import { categoryImages } from "@/lib/productImages";
import { SEO } from "@/components/SEO";

const trust = [
  { icon: Truck, title: "Envío a todo México", desc: "Entrega de 8 a 15 días hábiles" },
  { icon: ShieldCheck, title: "Desde 2009", desc: "17 años nos respaldan" },
  { icon: CreditCard, title: "Pago seguro", desc: "Mercado Pago, Clip o transferencia" },
  { icon: Headphones, title: "Atención personal", desc: "Asesoría antes y después" },
];

const Index = () => {
  const [featured, setFeatured] = useState<ProductCardData[]>([]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("products")
        .select("id, slug, name, short_description, base_price, images")
        .eq("featured", true)
        .eq("active", true)
        .limit(4);
      setFeatured((data ?? []) as ProductCardData[]);
    })();
  }, []);

  return (
    <>
      <SEO
        title="Salas y reposets de diseño en México"
        description="Mueble Loft — sofás, salas y sillones reclinables de calidad premium con envío a todo México. Pago seguro y garantía extendida."
      />

      {/* HERO — full-bleed, header overlays on top */}
      <section className="relative -mt-16 md:-mt-20 isolate overflow-hidden">
        <div className="relative h-[100svh] min-h-[640px] w-full">
          <img
            src={heroImg}
            alt="Sala moderna con sofá blanco modular sobre muros verde olivo — Mueble Loft"
            width={1920}
            height={1200}
            loading="eager"
            // @ts-expect-error fetchpriority no está en los typings de React 18 todavía
            fetchpriority="high"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover"
          />
          {/* Soft bottom gradient for text legibility */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-black/25" />

          {/* Bottom-left content block */}
          <div className="absolute inset-x-0 bottom-0">
            <div className="container-page pb-14 md:pb-20">
              <p className="text-sm tracking-wide text-white/85">{"\n"}</p>
              <h1 className="mt-3 font-display text-5xl leading-[1.02] text-white md:text-7xl lg:text-8xl">
                Confort que abraza
                <br className="hidden sm:block" /> tu hogar.
              </h1>
              <div className="mt-8">
                <Button asChild size="lg" className="rounded-full bg-white px-7 text-foreground hover:bg-white/90">
                  <Link to="/productos">Ver más</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="container-page py-20">
        <div className="mb-10 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">Categorías</p>
            <h2 className="mt-2 font-display text-4xl md:text-5xl">Encuentrá tu pieza ideal</h2>
          </div>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          {[
            { slug: "salas", title: "Salas", desc: "Sofás y modulares para tu sala de estar" },
            { slug: "reposets", title: "Reposets", desc: "Sillones reclinables para máximo confort" },
          ].map((c) => (
            <Link
              key={c.slug}
              to={`/${c.slug}`}
              className="group relative block aspect-[16/10] overflow-hidden rounded-2xl shadow-card-soft md:aspect-[4/3]"
            >
              <img
                src={categoryImages[c.slug]}
                alt={c.title}
                loading="lazy"
                width={1280}
                height={960}
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-overlay" />
              <div className="absolute bottom-0 left-0 p-6 md:p-8 text-background">
                <h3 className="font-display text-3xl md:text-4xl">{c.title}</h3>
                <p className="mt-1 max-w-md text-sm opacity-90">{c.desc}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium">
                  Ver colección <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* FEATURED PRODUCTS */}
      <section className="bg-secondary/40 py-20">
        <div className="container-page">
          <div className="mb-10 flex items-end justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">Destacados</p>
              <h2 className="mt-2 font-display text-4xl md:text-5xl">Lo más querido</h2>
            </div>
            <Button asChild variant="link" className="hidden md:inline-flex">
              <Link to="/productos">
                Ver todo <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </div>
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      </section>

      {/* TRUST */}
      <section className="container-page py-20">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {trust.map((t) => (
            <div key={t.title} className="flex items-start gap-4">
              <div className="rounded-full bg-primary/10 p-3 text-primary">
                <t.icon className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-medium">{t.title}</h4>
                <p className="mt-0.5 text-sm text-muted-foreground">{t.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* TESTIMONIAL */}
      <section className="bg-foreground text-background">
        <div className="container-page py-20 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Lo que dicen</p>
          <blockquote className="mx-auto mt-6 max-w-3xl font-display text-3xl leading-snug md:text-4xl">
            "El sillón Firenzi cambió la forma en que veo mi sala. La calidad supera por mucho lo que esperaba."
          </blockquote>
          <p className="mt-4 text-sm text-background/70">— Mariana G., Ciudad de México</p>
        </div>
      </section>
    </>
  );
};

export default Index;
