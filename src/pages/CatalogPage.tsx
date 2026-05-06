import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { ProductCard, type ProductCardData } from "@/components/storefront/ProductCard";
import { SEO } from "@/components/SEO";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getEffectivePrice } from "@/lib/salePrice";

type ProductWithStock = ProductCardData & {
  category_id: string | null;
  category?: { slug: string; name: string } | null;
  variants?: { stock: number }[];
};

type CatalogProps = {
  /** When omitted, falls back to the `:categorySlug` route param. If neither is set, shows all products. */
  categorySlug?: string;
  title?: string;
  description?: string;
};

export const CatalogPage = ({ categorySlug, title, description }: CatalogProps) => {
  const params = useParams();
  const slug = categorySlug ?? params.categorySlug;

  const [products, setProducts] = useState<ProductWithStock[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<"recent" | "price-asc" | "price-desc">("recent");
  const [categoryMeta, setCategoryMeta] = useState<{
    name: string;
    description: string | null;
    image_url: string | null;
  } | null>(null);

  // Load category meta when navigating via a dynamic slug route
  useEffect(() => {
    let cancelled = false;
    if (!slug) {
      setCategoryMeta(null);
      return;
    }
    (async () => {
      const { data } = await supabase
        .from("categories")
        .select("name, description, image_url")
        .eq("slug", slug)
        .maybeSingle();
      if (!cancelled) setCategoryMeta(data ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    (async () => {
      setLoading(true);

      // If filtering by category slug, first resolve product IDs from product_categories
      let allowedProductIds: string[] | null = null;
      if (slug) {
        const { data: cat } = await supabase
          .from("categories")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        if (cat?.id) {
          const { data: pcRows } = await supabase
            .from("product_categories")
            .select("product_id")
            .eq("category_id", cat.id);
          allowedProductIds = (pcRows ?? []).map((r: any) => r.product_id as string);
          if (allowedProductIds.length === 0) {
            setProducts([]);
            setLoading(false);
            return;
          }
        } else {
          setProducts([]);
          setLoading(false);
          return;
        }
      }

      let query = supabase
        .from("products")
        .select(
          "id, slug, name, short_description, base_price, sale_price, sale_starts_at, sale_ends_at, images, category_id, categories(slug, name), product_variants(stock)"
        )
        .eq("active", true);

      if (allowedProductIds) {
        query = query.in("id", allowedProductIds);
      }

      const { data, error } = await query;
      if (!error && data) {
        const mapped = data.map((p: any) => ({
          ...p,
          category: p.categories,
          variants: p.product_variants,
        })) as ProductWithStock[];
        setProducts(mapped);
      }
      setLoading(false);
    })();
  }, [slug]);

  const sorted = useMemo(() => {
    const arr = [...products];
    if (sort === "price-asc") arr.sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    if (sort === "price-desc") arr.sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    return arr;
  }, [products, sort]);

  // Resolved page header — props win, then category meta from DB, then sensible defaults
  const resolvedTitle = title ?? categoryMeta?.name ?? (slug ? "Categoría" : "Todos los productos");
  const resolvedDescription =
    description ?? categoryMeta?.description ?? (slug ? "" : "Salas y reposets de diseño.");

  // OG image: category cover → first product image → fallback
  const resolvedOgImage =
    categoryMeta?.image_url ?? products.find((p) => p.images?.length)?.images?.[0] ?? undefined;

  // Si esta vista se monta vía un alias (ej. /salas, /reposets) en lugar de
  // /categoria/<slug>, forzamos la canonical hacia /categoria/<slug> para
  // evitar contenido duplicado en Google.
  const canonicalPath = slug ? `/categoria/${slug}` : "/productos";

  return (
    <>
      <SEO
        title={resolvedTitle}
        description={resolvedDescription || resolvedTitle}
        image={resolvedOgImage}
        ogType="website"
        path={canonicalPath}
      />
      <section className="bg-gradient-soft">
        <div className="container-page py-14 md:py-20">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Colección</p>
          <h1 className="mt-2 font-display text-4xl md:text-6xl">{resolvedTitle}</h1>
          {resolvedDescription && (
            <p className="mt-3 max-w-2xl text-muted-foreground">{resolvedDescription}</p>
          )}
        </div>
      </section>

      <section className="container-page py-12">
        <div className="mb-8 flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            {loading ? "Cargando..." : `${sorted.length} productos`}
          </p>
          <Select value={sort} onValueChange={(v) => setSort(v as typeof sort)}>
            <SelectTrigger className="w-[200px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Más recientes</SelectItem>
              <SelectItem value="price-asc">Precio: menor a mayor</SelectItem>
              <SelectItem value="price-desc">Precio: mayor a menor</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <Skeleton className="aspect-[4/5] w-full" />
                <Skeleton className="mt-4 h-4 w-2/3" />
                <Skeleton className="mt-2 h-4 w-1/3" />
              </div>
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <p className="py-20 text-center text-muted-foreground">No hay productos para mostrar.</p>
        ) : (
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {sorted.map((p) => (
              <ProductCard
                key={p.id}
                product={{
                  ...p,
                  totalStock: p.variants?.reduce((s, v) => s + (v.stock ?? 0), 0) ?? 0,
                }}
              />
            ))}
          </div>
        )}
      </section>
    </>
  );
};

export default CatalogPage;
