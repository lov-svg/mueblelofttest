import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, ChevronUp, ImagePlus, Loader2, Save, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SEO } from "@/components/SEO";
import { MediaPickerDialog } from "@/components/admin/MediaPickerDialog";
import { uploadMediaAsset } from "@/lib/media";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type OptionValueLite = {
  id: string;
  value: string;
  hex: string | null;
  image_url: string | null;
  option_type_id: string;
};
type OptionTypeLite = { id: string; name: string };
type SiblingVariant = {
  id: string;
  label: string;
  image_url: string | null;
  value_ids: string[];
};

type VariantForm = {
  price: string;
  stock: string;
  sku: string;
  image_url: string | null;
};

const VariantEditPage = () => {
  const { productId, variantId } = useParams<{ productId: string; variantId: string }>();
  const navigate = useNavigate();

  const [authChecking, setAuthChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [productName, setProductName] = useState("");
  const [productImage, setProductImage] = useState<string | null>(null);
  const [productActive, setProductActive] = useState(true);

  const [optionTypes, setOptionTypes] = useState<OptionTypeLite[]>([]);
  const [variantValues, setVariantValues] = useState<OptionValueLite[]>([]);
  const [siblings, setSiblings] = useState<SiblingVariant[]>([]);
  const [search, setSearch] = useState("");

  const [form, setForm] = useState<VariantForm>({ price: "", stock: "0", sku: "", image_url: null });
  const savedSnapshotRef = useRef<string>("");
  const [snapshotVersion, setSnapshotVersion] = useState(0);

  // Block-navigation state (parity with ProductEditPage: shake the bar instead of dialog)
  const [shake, setShake] = useState(0);

  // Auth gate
  useEffect(() => {
    let mounted = true;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { navigate("/auth"); return; }
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id);
      const isAdmin = (roles ?? []).some((r) => r.role === "admin");
      if (!isAdmin) { navigate("/"); return; }
      if (mounted) setAuthChecking(false);
    })();
    return () => { mounted = false; };
  }, [navigate]);

  const load = useCallback(async () => {
    if (!productId || !variantId) return;
    setLoading(true);

    // Product (name, images, active)
    const { data: prod } = await supabase
      .from("products")
      .select("id, name, images, active, product_options(option_type_id, position)")
      .eq("id", productId)
      .maybeSingle();

    if (!prod) { toast.error("Producto no encontrado"); navigate("/admin"); return; }
    setProductName(prod.name);
    setProductImage((prod.images && prod.images[0]) ?? null);
    setProductActive(prod.active);

    // Option types ordered by product_options.position
    const orderedTypeIds = (prod.product_options ?? [])
      .slice()
      .sort((a: any, b: any) => a.position - b.position)
      .map((po: any) => po.option_type_id as string);

    if (orderedTypeIds.length) {
      const { data: types } = await supabase
        .from("option_types")
        .select("id, name")
        .in("id", orderedTypeIds);
      const ordered = orderedTypeIds
        .map((tid) => (types ?? []).find((t) => t.id === tid))
        .filter(Boolean) as OptionTypeLite[];
      setOptionTypes(ordered);
    } else {
      setOptionTypes([]);
    }

    // All variants of this product (for sidebar)
    const { data: allVariants } = await supabase
      .from("product_variants")
      .select("id, image_url, product_variant_values(option_type_id, option_value_id)")
      .eq("product_id", productId);

    const allValueIds = new Set<string>();
    (allVariants ?? []).forEach((v: any) => {
      v.product_variant_values.forEach((pv: any) => allValueIds.add(pv.option_value_id));
    });

    const { data: vals } = allValueIds.size
      ? await supabase
          .from("option_values")
          .select("id, value, hex, image_url, option_type_id")
          .in("id", Array.from(allValueIds))
      : { data: [] as OptionValueLite[] };
    const valueById = new Map<string, OptionValueLite>((vals ?? []).map((v) => [v.id, v]));

    const buildLabel = (valueIds: string[]) =>
      orderedTypeIds
        .map((tid) => valueIds.find((vid) => valueById.get(vid)?.option_type_id === tid))
        .map((vid) => (vid ? valueById.get(vid)?.value : null))
        .filter(Boolean)
        .join(" / ");

    const sibs: SiblingVariant[] = (allVariants ?? []).map((v: any) => {
      const valueIds = v.product_variant_values.map((pv: any) => pv.option_value_id);
      return {
        id: v.id,
        image_url: v.image_url,
        value_ids: valueIds,
        label: buildLabel(valueIds) || "(sin valores)",
      };
    });
    // Sort siblings stably by label
    sibs.sort((a, b) => a.label.localeCompare(b.label));
    setSiblings(sibs);

    // Current variant
    const { data: variant } = await supabase
      .from("product_variants")
      .select("id, price, stock, sku, image_url, product_variant_values(option_value_id)")
      .eq("id", variantId)
      .maybeSingle();

    if (!variant) { toast.error("Variante no encontrada"); navigate(`/admin/products/${productId}`); return; }

    const myValueIds: string[] = variant.product_variant_values.map((pv: any) => pv.option_value_id);
    const myValues = myValueIds.map((vid) => valueById.get(vid)).filter(Boolean) as OptionValueLite[];
    setVariantValues(myValues);

    const next: VariantForm = {
      price: String(variant.price ?? ""),
      stock: String(variant.stock ?? 0),
      sku: variant.sku ?? "",
      image_url: variant.image_url,
    };
    setForm(next);
    savedSnapshotRef.current = JSON.stringify(next);
    setSnapshotVersion((v) => v + 1);
    setLoading(false);
  }, [productId, variantId, navigate]);

  useEffect(() => { if (!authChecking) load(); }, [authChecking, load]);

  const isDirty = useMemo(() => {
    void snapshotVersion;
    return JSON.stringify(form) !== savedSnapshotRef.current;
  }, [form, snapshotVersion]);

  // Block in-app navigation while dirty; shake the bar instead (parity with ProductEditPage)
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const allowNavRef = useRef(false);
  const triggerShake = () => setShake((n) => n + 1);

  // 1) Intercept anchor clicks (covers <Link>)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!isDirtyRef.current || allowNavRef.current) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest("a") as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      try {
        const url = new URL(anchor.href, window.location.origin);
        if (url.origin !== window.location.origin) return;
        if (url.pathname === window.location.pathname) return;
      } catch { return; }
      e.preventDefault();
      e.stopPropagation();
      triggerShake();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // 2) Patch history.pushState / replaceState to catch programmatic navigate()
  useEffect(() => {
    const origPush = window.history.pushState;
    const origReplace = window.history.replaceState;
    const wrap = (orig: typeof window.history.pushState) =>
      function (this: History, data: any, unused: string, url?: string | URL | null) {
        if (isDirtyRef.current && !allowNavRef.current && url != null) {
          try {
            const next = new URL(String(url), window.location.origin);
            if (next.pathname !== window.location.pathname) {
              triggerShake();
              return;
            }
          } catch { /* fall through */ }
        }
        return orig.call(this, data, unused, url as any);
      };
    window.history.pushState = wrap(origPush) as typeof window.history.pushState;
    window.history.replaceState = wrap(origReplace) as typeof window.history.replaceState;
    return () => {
      window.history.pushState = origPush;
      window.history.replaceState = origReplace;
    };
  }, []);

  // 3) Block back/forward
  useEffect(() => {
    const onPop = () => {
      if (isDirtyRef.current && !allowNavRef.current) {
        triggerShake();
        window.history.pushState(null, "", window.location.href);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Warn on browser tab close / reload
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const onUploadImage = async (file: File) => {
    setUploading(true);
    try {
      const asset = await uploadMediaAsset(file);
      setForm((f) => ({ ...f, image_url: asset.url }));
      toast.success("Imagen subida a la biblioteca");
    } catch (err: any) {
      toast.error(`Error subiendo imagen: ${err?.message ?? "desconocido"}`);
    } finally {
      setUploading(false);
    }
  };

  const onSave = async () => {
    if (!variantId) return;
    if (!form.price || isNaN(Number(form.price))) { toast.error("Precio inválido"); return; }
    setSaving(true);
    const { error } = await supabase
      .from("product_variants")
      .update({
        price: Number(form.price),
        stock: Number(form.stock) || 0,
        sku: form.sku || null,
        image_url: form.image_url,
      })
      .eq("id", variantId);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    savedSnapshotRef.current = JSON.stringify(form);
    setSnapshotVersion((v) => v + 1);
    // Sync sibling list image
    setSiblings((prev) => prev.map((s) => (s.id === variantId ? { ...s, image_url: form.image_url } : s)));
    toast.success("Variante guardada");
  };

  const currentIndex = siblings.findIndex((s) => s.id === variantId);
  const currentLabel = siblings[currentIndex]?.label ?? "Variante";

  const goToSibling = (id: string) => {
    if (id === variantId) return;
    if (isDirty) { triggerShake(); return; }
    navigate(`/admin/products/${productId}/variants/${id}`);
  };

  const goPrev = () => {
    if (currentIndex > 0) goToSibling(siblings[currentIndex - 1].id);
  };
  const goNext = () => {
    if (currentIndex >= 0 && currentIndex < siblings.length - 1) goToSibling(siblings[currentIndex + 1].id);
  };

  const filteredSiblings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return siblings;
    return siblings.filter((s) => s.label.toLowerCase().includes(q));
  }, [siblings, search]);

  if (authChecking || loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      <SEO title={`${currentLabel} · ${productName}`} description={`Editar variante ${currentLabel}`} />

      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-6 pt-5">
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground min-w-0">
          <Button asChild variant="outline" size="icon" className="h-7 w-7 rounded-lg shrink-0">
            <Link to={`/admin/products/${productId}`} aria-label="Volver al producto">
              <ArrowLeft className="h-3.5 w-3.5" />
            </Link>
          </Button>
          <Link to={`/admin/products/${productId}`} className="hover:text-foreground truncate">
            {productName}
          </Link>
          <span>›</span>
          <span className="font-medium text-foreground truncate">{currentLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={goPrev} disabled={currentIndex <= 0} aria-label="Variante anterior">
            <ChevronUp className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={goNext} disabled={currentIndex < 0 || currentIndex >= siblings.length - 1} aria-label="Variante siguiente">
            <ChevronDown className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Body: 2 columns */}
      <div className="grid gap-6 px-6 py-5 lg:grid-cols-[320px_1fr]">
        {/* Sidebar */}
        <aside className="space-y-3">
          <div className="rounded-xl border bg-card p-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 overflow-hidden rounded-md border bg-muted/30">
                {productImage ? (
                  <img src={productImage} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-muted-foreground">
                    <ImagePlus className="h-4 w-4" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{productName}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                  <span className={cn(
                    "inline-flex items-center rounded-full px-1.5 py-0.5 text-[10.5px] font-medium",
                    productActive ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground",
                  )}>
                    {productActive ? "Activo" : "Borrador"}
                  </span>
                  <span>· {siblings.length} variantes</span>
                </div>
              </div>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar variantes"
              className="h-9 pl-8 text-[13px]"
            />
          </div>

          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="px-3 py-2 text-[11.5px] font-medium text-muted-foreground">
              {siblings.length} variantes
            </div>
            <ul className="max-h-[60vh] overflow-y-auto">
              {filteredSiblings.map((s) => {
                const isCurrent = s.id === variantId;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => goToSibling(s.id)}
                      className={cn(
                        "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-muted/40 border-t",
                        isCurrent && "bg-muted/60 font-medium",
                      )}
                    >
                      <div className="h-7 w-7 shrink-0 overflow-hidden rounded-md border bg-muted/30">
                        {s.image_url ? (
                          <img src={s.image_url} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="grid h-full w-full place-items-center text-muted-foreground">
                            <ImagePlus className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <span className="truncate">{s.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* Main panel */}
        <main className="space-y-5 pb-24">
          {/* Image + identity */}
          <section className="rounded-xl border bg-card p-4">
            <div className="flex items-start gap-4">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="grid h-[110px] w-[110px] cursor-pointer place-items-center overflow-hidden rounded-lg border-[1.5px] border-dashed bg-muted/20 hover:bg-muted/40 transition"
                  aria-label="Abrir biblioteca de imágenes"
                >
                  {form.image_url ? (
                    <img src={form.image_url} alt="" className="h-full w-full object-cover" />
                  ) : uploading ? (
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-muted-foreground">
                      <ImagePlus className="h-5 w-5" />
                      <span className="text-[10.5px]">Biblioteca</span>
                    </div>
                  )}
                </button>
                {form.image_url && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, image_url: null }))}
                    className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border bg-background text-muted-foreground shadow-sm hover:text-foreground"
                    aria-label="Quitar imagen"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold">{currentLabel}</div>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Sube una imagen exclusiva para esta combinación. Se mostrará a tus clientes cuando seleccionen esta variante.
                </p>
                <label className="mt-2 inline-block cursor-pointer text-[12.5px] text-primary hover:underline">
                  Agregar archivos
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onUploadImage(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              </div>
            </div>

            {variantValues.length > 0 && (
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {optionTypes.map((t) => {
                  const v = variantValues.find((x) => x.option_type_id === t.id);
                  return (
                    <div key={t.id}>
                      <Label className="text-[12px] text-muted-foreground">{t.name}</Label>
                      <Input readOnly value={v?.value ?? "—"} className="mt-1 h-9 cursor-default bg-muted/20 text-[13px]" />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Price */}
          <section className="rounded-xl border bg-card p-4">
            <h3 className="mb-3 text-[13px] font-semibold">Precio</h3>
            <div>
              <Label className="text-[12px] text-muted-foreground">Precio</Label>
              <div className="relative mt-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">$</span>
                <Input
                  type="number"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                  className="h-9 pl-7 text-[13px]"
                />
              </div>
            </div>
          </section>

          {/* Inventory */}
          <section className="rounded-xl border bg-card p-4">
            <h3 className="mb-3 text-[13px] font-semibold">Inventario</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-[12px] text-muted-foreground">En existencia</Label>
                <Input
                  type="number"
                  value={form.stock}
                  onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                  className="mt-1 h-9 text-[13px]"
                />
              </div>
              <div>
                <Label className="text-[12px] text-muted-foreground">SKU</Label>
                <Input
                  value={form.sku}
                  onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                  className="mt-1 h-9 text-[13px]"
                  placeholder="Opcional"
                />
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* Floating unsaved-changes bar (parity with ProductEditPage) */}
      {isDirty && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
          <div
            key={shake}
            className={`pointer-events-auto flex items-center gap-2 bg-foreground px-3 py-2 pl-5 text-background shadow-2xl ring-1 ring-black/10 ease-out ${shake > 0 ? "animate-shake" : "animate-in fade-in slide-in-from-bottom-3 duration-300"}`}
            style={{ borderRadius: 15 }}
          >
            <span className="text-sm font-medium">Cambios sin guardar</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 rounded-md px-3 text-background hover:bg-background/10 hover:text-background"
              onClick={() => {
                setForm(JSON.parse(savedSnapshotRef.current));
                setSnapshotVersion((v) => v + 1);
              }}
              disabled={saving}
            >
              Descartar
            </Button>
            <Button
              size="sm"
              className="h-8 rounded-md bg-[hsl(82_25%_55%)] px-4 text-background hover:bg-[hsl(82_25%_50%)]"
              onClick={onSave}
              disabled={saving}
            >
              {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
              Guardar
            </Button>
          </div>
        </div>
      )}

      <MediaPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        multiple={false}
        activeUrls={form.image_url ? [form.image_url] : []}
        onSelect={(urls) => {
          if (urls[0]) setForm((f) => ({ ...f, image_url: urls[0] }));
          setPickerOpen(false);
        }}
      />
    </>
  );
};

export default VariantEditPage;
