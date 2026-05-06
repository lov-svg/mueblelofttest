import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams, Link } from "react-router-dom";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from "lucide-react";
import DOMPurify from "dompurify";
import { supabase } from "@/integrations/supabase/client";
import { resolveProductImage, withImageWidth } from "@/lib/productImages";
import { formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SEO } from "@/components/SEO";
import { beginCheckout } from "@/lib/checkout";
import { isSaleActive } from "@/lib/salePrice";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import paymentMethodsImg from "@/assets/payment-methods.png";

type VariantValue = { option_type_id: string; option_value_id: string };

type Variant = {
  id: string;
  color: string | null;
  color_hex: string | null;
  material: string | null;
  price: number;
  stock: number;
  sku: string | null;
  image_url?: string | null;
  product_variant_values: VariantValue[];
};

type ProductOption = { option_type_id: string; position: number };

type Product = {
  id: string;
  slug: string;
  name: string;
  description: string;
  short_description: string | null;
  base_price: number;
  sale_price: number | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  images: string[];
  features: string[];
  product_variants: Variant[];
  product_options: ProductOption[];
};

type DisplayType = "text" | "color" | "image";

type OptionType = {
  id: string;
  name: string;
  slug: string;
  is_color: boolean;
  display_type: DisplayType;
};

type OptionValue = {
  id: string;
  option_type_id: string;
  value: string;
  hex: string | null;
  image_url: string | null;
};

type TabKey = "desc" | "features" | "shipping" | "care" | "faq";

const TABS: { key: TabKey; label: string }[] = [
  { key: "desc", label: "Descripción" },
  { key: "features", label: "Características" },
  { key: "shipping", label: "Envío y devoluciones" },
  { key: "care", label: "Cuidado" },
  { key: "faq", label: "Preguntas frecuentes" },
];

type Faq = { id: string; question: string; answer: string; display_order: number };

/** Split "Sofá Oslo" → ["Sofá", "Oslo"] so we can italicize the last word. */
const splitTitle = (name: string) => {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return { lead: name, tail: "" };
  return { lead: parts.slice(0, -1).join(" "), tail: parts[parts.length - 1] };
};

/** URL-friendly slug for option values, e.g. "Beige Claro" → "beige-claro". */
const slugifyValue = (s: string) =>
  s
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

const ProductPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [product, setProduct] = useState<Product | null>(null);
  const [optionTypes, setOptionTypes] = useState<OptionType[]>([]);
  const [optionValues, setOptionValues] = useState<OptionValue[]>([]);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [loading, setLoading] = useState(true);
  // Map: option_type_id -> selected option_value_id
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);
  const [tab, setTab] = useState<TabKey>("desc");

  useEffect(() => {
    document.body.classList.add("product-page-white");
    return () => document.body.classList.remove("product-page-white");
  }, []);


  useEffect(() => {
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from("products")
        .select(
          "id, slug, name, description, short_description, base_price, sale_price, sale_starts_at, sale_ends_at, images, features, og_title, og_description, og_image, product_options(option_type_id, position), product_variants(id, color, color_hex, material, price, stock, sku, image_url, product_variant_values(option_type_id, option_value_id))"
        )
        .eq("slug", slug!)
        .eq("active", true)
        .maybeSingle();

      const prod = data as Product | null;
      setProduct(prod);

      // Cargar FAQs en paralelo (no bloquea el render principal)
      if (prod?.id) {
        supabase
          .from("product_faqs")
          .select("id, question, answer, display_order")
          .eq("product_id", prod.id)
          .order("display_order", { ascending: true })
          .then(({ data: f }) => setFaqs((f ?? []) as Faq[]));
      } else {
        setFaqs([]);
      }

      if (prod) {
        const typeIds = (prod.product_options ?? []).map((o) => o.option_type_id);
        const valueIds = Array.from(
          new Set(
            (prod.product_variants ?? []).flatMap((v) =>
              (v.product_variant_values ?? []).map((pv) => pv.option_value_id)
            )
          )
        );

        const [{ data: ots }, { data: ovs }] = await Promise.all([
          typeIds.length
            ? supabase.from("option_types").select("id, name, slug, is_color, display_type").in("id", typeIds)
            : Promise.resolve({ data: [] as OptionType[] }),
          valueIds.length
            ? supabase
                .from("option_values")
                .select("id, option_type_id, value, hex, image_url")
                .in("id", valueIds)
            : Promise.resolve({ data: [] as OptionValue[] }),
        ]);

        setOptionTypes((ots ?? []) as OptionType[]);
        setOptionValues((ovs ?? []) as OptionValue[]);

        // Build initial selection: prefer URL query params (?tela=beige&base=caoba),
        // fallback to first in-stock variant.
        const types = (ots ?? []) as OptionType[];
        const values = (ovs ?? []) as OptionValue[];
        const fromUrl: Record<string, string> = {};
        types.forEach((t) => {
          const raw = searchParams.get(t.slug);
          if (!raw) return;
          const slugified = raw.toLowerCase();
          const match = values.find(
            (v) => v.option_type_id === t.id && slugifyValue(v.value) === slugified,
          );
          if (match) fromUrl[t.id] = match.id;
        });

        // Find a variant matching the URL selection (partial match acceptable)
        const matchedVariant = Object.keys(fromUrl).length
          ? prod.product_variants.find((v) => {
              const vMap: Record<string, string> = {};
              v.product_variant_values.forEach((pv) => {
                vMap[pv.option_type_id] = pv.option_value_id;
              });
              return Object.entries(fromUrl).every(([tid, vid]) => vMap[tid] === vid);
            })
          : null;

        const baseVariant =
          matchedVariant ??
          prod.product_variants.find((v) => v.stock > 0) ??
          prod.product_variants[0];

        if (baseVariant) {
          const initial: Record<string, string> = {};
          baseVariant.product_variant_values.forEach((pv) => {
            initial[pv.option_type_id] = pv.option_value_id;
          });
          setSelection(initial);
        }
      }

      setActiveImage(0);
      setLoading(false);
    })();
  }, [slug]);

  const sanitizedDescription = useMemo(
    () =>
      DOMPurify.sanitize(product?.description ?? "", {
        ALLOWED_TAGS: [
          "p", "br", "strong", "em", "u", "s", "blockquote", "ul", "ol", "li",
          "h1", "h2", "h3", "h4", "h5", "h6", "a", "code", "pre", "span", "div",
        ],
        ALLOWED_ATTR: ["href", "target", "rel", "class"],
        ADD_ATTR: ["target"],
      }),
    [product?.description]
  );

  // Reset gallery to variant image (index 0) whenever the selected variant image changes.
  // Computed here (before early returns) to keep hook order stable.
  const currentVariantImage = useMemo(() => {
    if (!product) return null;
    const orderedTypeIds = (product.product_options ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((o) => o.option_type_id);
    const v = product.product_variants.find((variant) => {
      const vMap: Record<string, string> = {};
      variant.product_variant_values.forEach((pv) => { vMap[pv.option_type_id] = pv.option_value_id; });
      return orderedTypeIds.every((tid) => selection[tid] && vMap[tid] === selection[tid]);
    });
    return v?.image_url ?? null;
  }, [product, selection]);

  useEffect(() => {
    if (currentVariantImage) setActiveImage(0);
  }, [currentVariantImage]);

  // Sync current selection → URL query params (e.g. ?tela=beige&base=caoba).
  // Uses option type slug as the key and a slugified option value as the value.
  useEffect(() => {
    if (!product || optionTypes.length === 0 || optionValues.length === 0) return;
    if (Object.keys(selection).length === 0) return;

    const next = new URLSearchParams(searchParams);
    let changed = false;

    optionTypes.forEach((t) => {
      const valId = selection[t.id];
      const val = valId ? optionValues.find((v) => v.id === valId) : null;
      const slugVal = val ? slugifyValue(val.value) : null;
      const current = next.get(t.slug);
      if (slugVal && current !== slugVal) {
        next.set(t.slug, slugVal);
        changed = true;
      } else if (!slugVal && current) {
        next.delete(t.slug);
        changed = true;
      }
    });

    if (changed) setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, optionTypes, optionValues, product]);

  if (loading) {
    return (
      <div className="container-page grid gap-12 py-12 lg:grid-cols-[1fr_380px]">
        <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
        <Skeleton className="h-[520px] w-full rounded-2xl" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="container-page py-20 text-center">
        <p className="text-muted-foreground">Producto no encontrado.</p>
        <Button asChild variant="link" className="mt-4">
          <Link to="/productos">Volver al catálogo</Link>
        </Button>
      </div>
    );
  }

  // Resolve the variant whose value-set exactly matches the current selection
  const orderedTypes = [...(product.product_options ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((o) => optionTypes.find((t) => t.id === o.option_type_id))
    .filter((t): t is OptionType => Boolean(t));

  const selectedVariant =
    product.product_variants.find((v) => {
      const vMap: Record<string, string> = {};
      v.product_variant_values.forEach((pv) => { vMap[pv.option_type_id] = pv.option_value_id; });
      return orderedTypes.every((t) => selection[t.id] && vMap[t.id] === selection[t.id]);
    }) ?? null;

  const onSale = isSaleActive(product.sale_price, product.sale_starts_at, product.sale_ends_at);
  const effectiveBase = onSale && product.sale_price ? Number(product.sale_price) : product.base_price;
  // Apply same discount ratio to variant prices when a sale is active
  const discountRatio = onSale && product.sale_price ? Number(product.sale_price) / product.base_price : 1;
  const rawPrice = selectedVariant?.price ?? product.base_price;
  const currentPrice = onSale ? Math.round(rawPrice * discountRatio) : rawPrice;
  const originalPrice = onSale ? rawPrice : null;
  const inStock = selectedVariant ? selectedVariant.stock > 0 : product.product_variants.length === 0;
  const maxQty = Math.min(selectedVariant?.stock ?? 99, 10);
  const baseImages = product.images.length ? product.images : ["/placeholder.svg"];
  const variantImage = selectedVariant?.image_url ?? null;
  const images = variantImage
    ? [variantImage, ...baseImages.filter((i) => i !== variantImage)]
    : baseImages;
  const isHtmlDescription = /<\/?[a-z][\s\S]*>/i.test(product.description ?? "");
  const { lead, tail } = splitTitle(product.name);

  // Resolve readable name for a selected option_value
  const valueName = (typeId: string): string => {
    const valId = selection[typeId];
    if (!valId) return "—";
    return optionValues.find((v) => v.id === valId)?.value ?? "—";
  };

  const variantSummary =
    orderedTypes.length > 0
      ? orderedTypes.map((t) => valueName(t.id)).filter((s) => s && s !== "—").join(" · ") ||
        "Selecciona una variante"
      : "Selecciona una variante";

  // Swatch (hex or image) of the first option type's currently selected value (e.g. "Tela" for /producto/nursi)
  const firstTypeSwatch: { hex: string | null; image: string | null } = (() => {
    const firstType = orderedTypes[0];
    if (!firstType) return { hex: null, image: null };
    const valId = selection[firstType.id];
    if (!valId) return { hex: null, image: null };
    const val = optionValues.find((v) => v.id === valId);
    return { hex: val?.hex ?? null, image: (val as any)?.image_url ?? null };
  })();

  // Pick a value: keep other selections, but if the new combo doesn't exist, snap other types
  // to a compatible value (preferring in-stock).
  const pickValue = (typeId: string, valueId: string) => {
    setQuantity(1);
    const next: Record<string, string> = { ...selection, [typeId]: valueId };

    const matches = (v: Variant) => {
      const vMap: Record<string, string> = {};
      v.product_variant_values.forEach((pv) => { vMap[pv.option_type_id] = pv.option_value_id; });
      return orderedTypes.every((t) => !next[t.id] || vMap[t.id] === next[t.id]);
    };

    if (!product.product_variants.some(matches)) {
      // Try to find any variant containing this value and snap the rest to it
      const candidate =
        product.product_variants
          .filter((v) => v.product_variant_values.some((pv) => pv.option_value_id === valueId))
          .sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0))[0];
      if (candidate) {
        const snap: Record<string, string> = {};
        candidate.product_variant_values.forEach((pv) => { snap[pv.option_type_id] = pv.option_value_id; });
        setSelection(snap);
        return;
      }
    }
    setSelection(next);
  };

  // Returns true if there exists at least one in-stock variant containing this value,
  // honoring the rest of the current selection.
  const valueAvailable = (typeId: string, valueId: string) => {
    return product.product_variants.some((v) => {
      const vMap: Record<string, string> = {};
      v.product_variant_values.forEach((pv) => { vMap[pv.option_type_id] = pv.option_value_id; });
      if (vMap[typeId] !== valueId) return false;
      // Other types: if user selected something, ignore (we allow snapping); just require stock
      return v.stock > 0;
    });
  };

  const sku =
    selectedVariant?.sku ??
    `${product.slug.toUpperCase().slice(0, 12)}${selectedVariant ? `-${selectedVariant.id.slice(0, 4).toUpperCase()}` : ""}`;

  const goPrev = () => setActiveImage((i) => (i - 1 + images.length) % images.length);
  const goNext = () => setActiveImage((i) => (i + 1) % images.length);

  const handleBuyNow = () => {
    if (product.product_variants.length > 0 && (!selectedVariant || !inStock)) {
      toast.error("Selecciona una variante disponible");
      return;
    }
    beginCheckout({
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      productImage: resolveProductImage(images[activeImage] ?? images[0]),
      variantId: selectedVariant?.id ?? "",
      variantLabel: variantSummary,
      variantColorHex: selectedVariant?.color_hex,
      unitPrice: Number(currentPrice),
      quantity,
    });
    navigate("/checkout");
  };

  const canonicalUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/producto/${product.slug}`
      : `https://muebleloft.com/producto/${product.slug}`;

  const productLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.short_description ?? product.name,
    image: images.slice(0, 5).map((i) => withImageWidth(resolveProductImage(i), 1200)),
    sku,
    brand: { "@type": "Brand", name: "Mueble Loft" },
    offers: {
      "@type": "Offer",
      priceCurrency: "MXN",
      price: Number(currentPrice).toFixed(2),
      availability: inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url: canonicalUrl,
    },
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: "https://muebleloft.com/" },
      { "@type": "ListItem", position: 2, name: "Productos", item: "https://muebleloft.com/productos" },
      { "@type": "ListItem", position: 3, name: product.name, item: canonicalUrl },
    ],
  };

  const faqLd = faqs.length
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({
          "@type": "Question",
          name: f.question,
          acceptedAnswer: { "@type": "Answer", text: f.answer },
        })),
      }
    : null;

  const jsonLd = [productLd, breadcrumbLd, ...(faqLd ? [faqLd] : [])];

  return (
    <>
      <SEO
        title={product.name}
        description={(() => {
          // Meta description ideal entre 50–160 chars. Limpiamos HTML y recortamos.
          const raw =
            (product as any).og_description?.trim() ||
            product.short_description?.trim() ||
            (product.description ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
          if (!raw) return product.name;
          if (raw.length <= 160) return raw;
          return raw.slice(0, 157).replace(/\s+\S*$/, "") + "…";
        })()}
        image={withImageWidth(resolveProductImage(images[0]), 1200)}
        ogType="product"
        ogTitle={(product as any).og_title ?? undefined}
        ogDescription={(product as any).og_description ?? undefined}
        ogImage={(product as any).og_image ?? undefined}
        jsonLd={jsonLd}
      />

      {/* Breadcrumb */}
      <div className="container-page pt-6">
        <nav
          aria-label="Breadcrumb"
          className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          <Link to="/" className="hover:text-foreground transition-colors">Inicio</Link>
          <span className="mx-2">/</span>
          <Link to="/productos" className="hover:text-foreground transition-colors">Productos</Link>
          <span className="mx-2">/</span>
          <span className="text-foreground">{product.name}</span>
        </nav>
      </div>

      <main className="container-page grid grid-cols-1 gap-x-10 gap-y-6 py-6 pb-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-x-12">
        {/* ROW 1 — title (left) */}
        <div className="min-w-0 lg:max-w-[720px]">
          <p className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
            {sku}
          </p>
          <h1 className="font-display text-4xl font-normal leading-none tracking-tight md:text-[52px]">
            {lead}{" "}
            {tail && <span className="italic text-muted-foreground">{tail}</span>}
          </h1>
        </div>

        {/* ROW 1 — price (right, aligned with title row) */}
        <div className="flex flex-nowrap items-center gap-3 self-end">
          <span className={`font-display text-4xl font-normal tracking-tight whitespace-nowrap ${onSale ? "text-destructive" : ""}`}>
            {formatPrice(currentPrice)}
          </span>
          {originalPrice && (
            <span className="text-lg text-muted-foreground line-through">
              {formatPrice(originalPrice)}
            </span>
          )}
            {originalPrice && currentPrice < originalPrice && (
              <span className="rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-background bg-destructive">
                -{Math.round((1 - currentPrice / originalPrice) * 100)}% OFF
              </span>
            )}
          {!inStock && (
            <span className="rounded bg-foreground px-2 py-1 text-[10px] font-medium uppercase tracking-[0.16em] text-background">
              Agotado
            </span>
          )}
        </div>

        {/* ROW 2 — gallery (left) */}
        <div className="flex min-w-0 flex-col gap-6 lg:max-w-[720px]">

          {/* Gallery */}
          <div className="flex flex-col gap-3">
            <div className="relative aspect-[4/5] max-h-[700px] overflow-hidden rounded-[10px] border border-border bg-card">
              <img
                src={withImageWidth(resolveProductImage(images[activeImage]), 1200)}
                alt={product.name}
                className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
              />

              {/* chrome */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between p-4">
                {selectedVariant ? (
                  <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-border bg-background/85 px-3.5 py-2 text-[11px] uppercase tracking-[0.14em] text-foreground/85 backdrop-blur-md">
                    {firstTypeSwatch.image ? (
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-foreground/10 bg-cover bg-center"
                        style={{ backgroundImage: `url(${firstTypeSwatch.image})` }}
                      />
                    ) : firstTypeSwatch.hex ? (
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-foreground/10"
                        style={{ background: firstTypeSwatch.hex }}
                      />
                    ) : null}
                    {variantSummary}
                  </div>
                ) : <span />}
                <div className="rounded-full bg-foreground/85 px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-background">
                  {String(activeImage + 1).padStart(2, "0")} / {String(images.length).padStart(2, "0")}
                </div>
              </div>

              {/* arrows */}
              {images.length > 1 && (
                <div className="absolute inset-x-0 top-1/2 z-10 flex -translate-y-1/2 justify-between px-4">
                  <button
                    onClick={goPrev}
                    aria-label="Imagen anterior"
                    className="grid h-10 w-10 place-items-center rounded-full border border-border bg-background/90 text-foreground transition-all hover:bg-foreground hover:text-background"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    onClick={goNext}
                    aria-label="Imagen siguiente"
                    className="grid h-10 w-10 place-items-center rounded-full border border-border bg-background/90 text-foreground transition-all hover:bg-foreground hover:text-background"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* overlay thumbs (Zara-style) */}
              {images.length > 1 && (() => {
                const THUMB_H = 56;
                const THUMB_W_ACTIVE = 56;
                const THUMB_W_INACTIVE = 44;
                const GAP = 6;
                const PAD = 6;
                const frameLeft =
                  PAD + activeImage * (THUMB_W_INACTIVE + GAP);
                return (
                  <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3 sm:bottom-4">
                    <div
                      className="pointer-events-auto relative flex items-center rounded-2xl bg-background/95 shadow-elevated backdrop-blur-md ring-1 ring-border/60"
                      style={{ gap: `${GAP}px`, padding: `${PAD}px` }}
                    >
                      {/* moving selection frame */}
                      <span
                        aria-hidden
                        className="pointer-events-none absolute top-1.5 rounded-xl ring-2 ring-foreground transition-all duration-300 ease-out"
                        style={{
                          height: `${THUMB_H}px`,
                          width: `${THUMB_W_ACTIVE}px`,
                          transform: `translateX(${frameLeft - PAD}px)`,
                          left: `${PAD}px`,
                        }}
                      />
                      {images.map((img, i) => {
                        const isActive = i === activeImage;
                        return (
                          <button
                            key={i}
                            onClick={() => setActiveImage(i)}
                            aria-label={`Imagen ${i + 1}`}
                            className="relative overflow-hidden rounded-xl bg-card transition-[width] duration-300 ease-out"
                            style={{
                              height: `${THUMB_H}px`,
                              width: `${isActive ? THUMB_W_ACTIVE : THUMB_W_INACTIVE}px`,
                            }}
                          >
                            <img
                              src={withImageWidth(resolveProductImage(img), 160)}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* RIGHT — sticky configurator card */}
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 shadow-card">
            <div className="border-b border-border pb-4">
              {product.short_description && (
                <p className="mb-3 text-[13px] leading-relaxed text-foreground/75">
                  {product.short_description}
                </p>
              )}
              <p className="mb-1.5 text-[10.5px] uppercase tracking-[0.2em] text-muted-foreground">
                Configurar variante
              </p>
              <p className="font-display font-medium text-xs text-black/0">{product.name}</p>
              <p className="mt-1.5 text-[12.5px] text-foreground/80">{variantSummary}</p>
            </div>

            {/* Dynamic option groups (Tela, Base, …) */}
            {orderedTypes.map((t) => {
              const values = optionValues
                .filter((v) => v.option_type_id === t.id)
                .filter((v) =>
                  product.product_variants.some((pv) =>
                    pv.product_variant_values.some((vv) => vv.option_value_id === v.id)
                  )
                );
              if (values.length === 0) return null;

              return (
                <VariantGroup key={t.id} label={t.name} value={valueName(t.id)}>
                  <div className="flex flex-wrap gap-2">
                    {values.map((v) => {
                      const selected = selection[t.id] === v.id;
                      const available = valueAvailable(t.id, v.id);
                      const display = t.display_type ?? (t.is_color ? "color" : "text");

                      if (display === "color") {
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => pickValue(t.id, v.id)}
                            title={v.value}
                            aria-label={v.value}
                            className={cn(
                              "relative h-10 w-10 overflow-hidden rounded-lg border-[1.5px] transition-all hover:-translate-y-0.5",
                              selected ? "border-foreground shadow-[inset_0_0_0_2px_hsl(var(--background))]" : "border-border",
                              !available && "opacity-50"
                            )}
                            style={{ background: v.hex ?? "hsl(var(--muted))" }}
                          >
                            {selected && (
                              <span className="absolute inset-0 grid place-items-center">
                                <Check className="h-3.5 w-3.5 text-background drop-shadow-[0_0_2px_rgba(0,0,0,0.6)]" />
                              </span>
                            )}
                          </button>
                        );
                      }

                      if (display === "image") {
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => pickValue(t.id, v.id)}
                            title={v.value}
                            aria-label={v.value}
                            className={cn(
                              "relative h-10 w-10 overflow-hidden rounded-lg border-[1.5px] transition-all hover:-translate-y-0.5",
                              selected ? "border-foreground shadow-[inset_0_0_0_2px_hsl(var(--background))]" : "border-border",
                              !available && "opacity-50"
                            )}
                          >
                            {v.image_url ? (
                              <img src={v.image_url} alt={v.value} className="h-full w-full object-cover" />
                            ) : (
                              <span className="grid h-full w-full place-items-center bg-muted text-[10px] text-muted-foreground">
                                {v.value.slice(0, 2)}
                              </span>
                            )}
                            {selected && (
                              <span className="absolute inset-0 grid place-items-center bg-foreground/30">
                                <Check className="h-3.5 w-3.5 text-background drop-shadow-[0_0_2px_rgba(0,0,0,0.6)]" />
                              </span>
                            )}
                          </button>
                        );
                      }

                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => pickValue(t.id, v.id)}
                          className={cn(
                            "inline-flex items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 py-2.5 text-[12.5px] transition-all",
                            selected
                              ? "border-foreground bg-foreground text-background"
                              : "border-border bg-card text-foreground/80 hover:border-foreground/60",
                            !available && "opacity-50"
                          )}
                        >
                          <span>{v.value}</span>
                        </button>
                      );
                    })}
                  </div>
                </VariantGroup>
              );
            })}

            {/* Fallback when no option types configured */}
            {orderedTypes.length === 0 && product.product_variants.length > 0 && (
              <VariantGroup label="Variante" value={variantSummary}>
                <div className="flex flex-wrap gap-2">
                  {product.product_variants.map((v) => {
                    const out = v.stock <= 0;
                    const selected = selectedVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          const map: Record<string, string> = {};
                          v.product_variant_values.forEach((pv) => { map[pv.option_type_id] = pv.option_value_id; });
                          setSelection(map);
                          setQuantity(1);
                        }}
                        disabled={out}
                        className={cn(
                          "inline-flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-[12.5px] transition-all",
                          selected
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-card text-foreground/80 hover:border-foreground/60",
                          out && "cursor-not-allowed opacity-40"
                        )}
                      >
                        {[v.color, v.material].filter(Boolean).join(" · ") || "Variante"}
                      </button>
                    );
                  })}
                </div>
              </VariantGroup>
            )}



            {/* Qty */}
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
                Cantidad
              </span>
              <div className="flex items-center overflow-hidden rounded-lg border border-border">
                <button
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  aria-label="Restar"
                  className="grid h-9 w-9 place-items-center text-foreground/70 transition-colors hover:bg-muted disabled:opacity-40"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center text-sm font-medium">{quantity}</span>
                <button
                  onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  disabled={quantity >= maxQty}
                  aria-label="Sumar"
                  className="grid h-9 w-9 place-items-center text-foreground/70 transition-colors hover:bg-muted disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* CTAs */}
            {(() => {
              const hasVariants = product.product_variants.length > 0;
              const noSelection = hasVariants && !selectedVariant;
              const outOfStock = !noSelection && !inStock;
              const label = outOfStock ? "Sin stock" : "Comprar ahora";
              const showIcon = !outOfStock;
              return (
                <button
                  onClick={handleBuyNow}
                  disabled={noSelection || !inStock}
                  className="inline-flex items-center justify-center gap-2.5 rounded-[10px] bg-foreground px-4 py-4 text-[13px] font-medium uppercase tracking-[0.18em] text-background transition-all hover:-translate-y-px hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {label}
                  {showIcon && <ShoppingBag className="h-4 w-4" />}
                </button>
              );
            })()}

            {/* Pago seguro */}
            <div className="flex flex-col items-center gap-1.5 pt-1">
              <img
                src={paymentMethodsImg}
                alt="Métodos de pago: Visa, Mastercard, PayPal y Mercado Pago"
                className="h-6 w-auto opacity-90"
                loading="lazy"
              />
              <span className="text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">
                Pago seguro y protegido
              </span>
            </div>
          </div>
        </aside>
      </main>

      {/* Tabs */}
      <section className="container-page pb-20">
        <div className="flex gap-7 border-b border-border overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "relative whitespace-nowrap py-3.5 text-[13px] tracking-wide transition-colors",
                tab === t.key
                  ? "text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid max-w-5xl gap-12 py-8 md:grid-cols-[1.2fr_1fr]">
          {tab === "desc" && (
            <>
              <div>
                {isHtmlDescription ? (
                  <div
                    className="prose prose-sm max-w-none text-foreground/85 prose-headings:font-display prose-headings:text-foreground prose-strong:text-foreground prose-a:text-primary"
                    dangerouslySetInnerHTML={{ __html: sanitizedDescription }}
                  />
                ) : (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/85">
                    {product.description}
                  </p>
                )}
              </div>
              <SpecList
                items={[
                  ...orderedTypes.map((t) => [t.name, valueName(t.id)] as [string, string]),
                  ...(selectedVariant?.sku ? [["SKU", selectedVariant.sku] as [string, string]] : []),
                ]}
              />
            </>
          )}

          {tab === "features" && (
            <>
              <ul className="space-y-2.5 text-sm text-foreground/85">
                {product.features.length > 0 ? (
                  product.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <span>{f}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-muted-foreground">Sin características registradas.</li>
                )}
              </ul>
              <div />
            </>
          )}

          {tab === "shipping" && (
            <>
              <div className="space-y-3 text-sm leading-relaxed text-foreground/85">
                <p>
                  Envío a todo México en 5–10 días hábiles. Envío gratis en compras mayores
                  a $15,000 MXN. Armado incluido en CDMX, GDL y MTY.
                </p>
                <p>
                  30 días para devoluciones desde la entrega. El producto debe estar en
                  condiciones originales.
                </p>
              </div>
              <SpecList
                items={[
                  ["Tiempo", "5–10 días hábiles"],
                  ["Costo", "Gratis (>$15,000)"],
                  ["Devolución", "30 días"],
                ]}
              />
            </>
          )}

          {tab === "care" && (
            <>
              <div className="space-y-3 text-sm leading-relaxed text-foreground/85">
                <p>
                  Aspira semanalmente con boquilla suave. Para manchas líquidas, absorbe con
                  paño limpio sin frotar. Evita exposición prolongada al sol.
                </p>
              </div>
              <SpecList
                items={[
                  ["Limpieza", "Paño húmedo"],
                  ["Garantía", "Garantía de fábrica"],
                ]}
              />
            </>
          )}

          {tab === "faq" && (
            <>
              <div className="space-y-4">
                {faqs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aún no hay preguntas frecuentes para este producto.
                  </p>
                ) : (
                  <dl className="space-y-4">
                    {faqs.map((f) => (
                      <div key={f.id} className="rounded-lg border border-border bg-card p-4">
                        <dt>
                          <h3 className="text-sm font-semibold text-foreground">
                            {f.question}
                          </h3>
                        </dt>
                        <dd className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground/80">
                          {f.answer}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
              <div />
            </>
          )}
        </div>
      </section>
    </>
  );
};

const VariantGroup = ({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: React.ReactNode;
}) => (
  <div className="flex flex-col gap-2.5">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-[13px] font-medium text-foreground">
        {label}
      </span>
      {value && value !== "—" && (
        <span
          className="inline-flex items-center rounded-full px-3 py-1 text-[12.5px] font-medium text-white"
          style={{ background: "#778143" }}
        >
          {value}
        </span>
      )}
    </div>
    {children}
  </div>
);

const SpecList = ({ items }: { items: [string, string][] }) => (
  <div className="flex flex-col gap-2 text-[13px]">
    {items.map(([k, v]) => (
      <div
        key={k}
        className="flex items-center justify-between border-b border-dotted border-border py-2.5"
      >
        <span className="text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">
          {k}
        </span>
        <span className="text-foreground">{v}</span>
      </div>
    ))}
  </div>
);

export default ProductPage;
