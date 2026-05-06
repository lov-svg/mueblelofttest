import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, CalendarIcon, ChevronDown, ChevronUp, Copy, ExternalLink, GripVertical, ImagePlus, Info,
  Loader2, Pencil, Plus, Save, Search, Settings, Tag, Trash2, X,
} from "lucide-react";
import { cdmxStartOfDayISO, cdmxEndOfDayISO, cdmxDateFromISO, formatCDMXDay } from "@/lib/salePrice";
import ReactQuill from "react-quill";
import "react-quill/dist/quill.snow.css";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { MoreHorizontal } from "lucide-react";
import { SEO } from "@/components/SEO";
import { MediaPickerDialog } from "@/components/admin/MediaPickerDialog";
import { ProductFaqsPanel } from "@/components/admin/ProductFaqsPanel";
import { formatPrice } from "@/lib/format";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Category = { id: string; name: string };
type DisplayType = "text" | "color" | "image";
type OptionType = { id: string; name: string; slug: string; is_color: boolean; display_type: DisplayType };
type OptionValue = { id: string; option_type_id: string; value: string; hex: string | null; image_url: string | null; display_order: number };

type ProductForm = {
  name: string;
  slug: string;
  description: string;
  short_description: string;
  base_price: string;
  sale_price: string;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  category_id: string | null;
  category_ids: string[];
  images: string[];
  features: string[];
  active: boolean;
  featured: boolean;
  og_title: string;
  og_description: string;
  og_image: string;
  free_shipping: boolean;
  shipping_cost: string;
};

type SelectedOption = {
  option_type_id: string;
  value_ids: string[];
};

type VariantRow = {
  key: string;
  id?: string;
  value_ids: string[];
  price: string;
  stock: string;
  sku: string;
  image_url?: string | null;
};

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const variantKey = (valueIds: string[]) => [...valueIds].sort().join("|");

const cartesian = <T,>(arrays: T[][]): T[][] =>
  arrays.reduce<T[][]>((acc, curr) => acc.flatMap((a) => curr.map((c) => [...a, c])), [[]]);

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

const emptyForm: ProductForm = {
  name: "", slug: "", description: "", short_description: "",
  base_price: "", sale_price: "", sale_starts_at: null, sale_ends_at: null,
  category_id: null, category_ids: [], images: [], features: [],
  active: true, featured: false,
  og_title: "", og_description: "", og_image: "",
  free_shipping: false, shipping_cost: "",
};

const buildProductSnapshot = (form: ProductForm, selectedOptions: SelectedOption[], variants: VariantRow[]) => JSON.stringify({
  f: form,
  o: selectedOptions.map((o) => ({ t: o.option_type_id, v: [...o.value_ids].sort() })),
  v: variants
    .map((vr) => ({ k: vr.key, p: vr.price, s: vr.stock, sk: vr.sku }))
    .sort((a, b) => a.k.localeCompare(b.k)),
});

const quillModules = {
  toolbar: [
    [{ header: [2, 3, false] }],
    ["bold", "italic", "underline", "strike"],
    [{ list: "ordered" }, { list: "bullet" }],
    [{ align: [] }],
    ["link", "blockquote"],
    ["clean"],
  ],
};

const ProductEditPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = !id || id === "new";

  const [authChecking, setAuthChecking] = useState(true);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [productId, setProductId] = useState<string | null>(isNew ? null : (id ?? null));
  const savedSnapshotRef = useRef<string>("");
  const [snapshotVersion, setSnapshotVersion] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [descriptionMode, setDescriptionMode] = useState<"editor" | "html">("editor");
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [categories, setCategories] = useState<Category[]>([]);
  const [optionTypes, setOptionTypes] = useState<OptionType[]>([]);
  const [optionValues, setOptionValues] = useState<OptionValue[]>([]);

  const [selectedOptions, setSelectedOptions] = useState<SelectedOption[]>([]);
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [selectedVariantKeys, setSelectedVariantKeys] = useState<Set<string>>(new Set());
  const [bulkEditField, setBulkEditField] = useState<null | "price" | "stock" | "sku">(null);
  const [bulkEditValue, setBulkEditValue] = useState("");
  const [groupBy, setGroupBy] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const collapseInitRef = useRef<string | null>(null);
  const [variantSearch, setVariantSearch] = useState("");
  const [variantSearchOpen, setVariantSearchOpen] = useState(false);
  const variantSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [optionDraggingIdx, setOptionDraggingIdx] = useState<number | null>(null);
  const [optionDragOverIdx, setOptionDragOverIdx] = useState<number | null>(null);
  const [optionDragPos, setOptionDragPos] = useState<{ top: number; width: number; height: number; offsetY: number } | null>(null);
  const optionRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const optionListRef = useRef<HTMLDivElement | null>(null);
  const optionDragStateRef = useRef<{ fromIdx: number; pointerId: number; grabOffsetY: number; width: number; height: number; rowMidsY: number[] } | null>(null);

  const [featureInput, setFeatureInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [pickerMode, setPickerMode] = useState<null | "images" | "og">(null);
  const [pickerOpenForAdd, setPickerOpenForAdd] = useState(false);
  const [editingSeo, setEditingSeo] = useState(false);
  const [editingOg, setEditingOg] = useState(false);

  const dragImageIdx = useRef<number | null>(null);

  // Auth gate
  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      if (!data.session) { navigate("/auth", { replace: true }); return; }
      const { data: roles } = await supabase
        .from("user_roles").select("role")
        .eq("user_id", data.session.user.id).eq("role", "admin");
      if (!roles?.length) { navigate("/", { replace: true }); return; }
      setAuthChecking(false);
    });
    return () => { mounted = false; };
  }, [navigate]);

  // Load catalog
  useEffect(() => {
    if (authChecking) return;
    (async () => {
      const [{ data: c }, { data: t }, { data: v }] = await Promise.all([
        supabase.from("categories").select("id, name").order("display_order"),
        supabase.from("option_types").select("*").order("display_order").order("name"),
        supabase.from("option_values").select("*").order("display_order").order("value"),
      ]);
      setCategories((c ?? []) as Category[]);
      setOptionTypes((t ?? []) as OptionType[]);
      setOptionValues((v ?? []) as OptionValue[]);
    })();
  }, [authChecking]);

  // Load product if editing
  useEffect(() => {
    if (authChecking) return;
    if (isNew) {
      // Baseline snapshot for "new product" so the floating bar appears once user types
      setTimeout(() => {
        savedSnapshotRef.current = JSON.stringify({
          f: emptyForm,
          o: [],
          v: [],
        });
        setSnapshotVersion((n) => n + 1);
      }, 0);
      return;
    }
    if (!id) return;
    (async () => {
      const isInitialLoad = reloadKey === 0;
      if (isInitialLoad) setLoading(true);
      const [{ data: p, error }, { data: liveValues }, { data: liveTypes }, { data: pcRows }] = await Promise.all([
        supabase
          .from("products")
          .select("*, product_options(option_type_id, position), product_variants(id, price, stock, sku, image_url, product_variant_values(option_type_id, option_value_id))")
          .eq("id", id)
          .maybeSingle(),
        supabase.from("option_values").select("id, option_type_id"),
        supabase.from("option_types").select("id"),
        supabase.from("product_categories").select("category_id").eq("product_id", id),
      ]);
      const productCategoryIds = (pcRows ?? []).map((r: any) => r.category_id as string);

      if (error || !p) {
        toast.error("Producto no encontrado");
        navigate("/admin");
        return;
      }

      const validValueIds = new Set((liveValues ?? []).map((v) => v.id));
      const validTypeIds = new Set((liveTypes ?? []).map((t) => t.id));

      setForm({
        name: p.name,
        slug: p.slug,
        description: p.description ?? "",
        short_description: p.short_description ?? "",
        base_price: String(p.base_price),
        sale_price: (() => {
          const ends = (p as any).sale_ends_at;
          if (ends && new Date(ends) < new Date()) return "";
          return (p as any).sale_price != null ? String((p as any).sale_price) : "";
        })(),
        sale_starts_at: (() => {
          const ends = (p as any).sale_ends_at;
          if (ends && new Date(ends) < new Date()) return null;
          return (p as any).sale_starts_at ?? null;
        })(),
        sale_ends_at: (() => {
          const ends = (p as any).sale_ends_at;
          if (ends && new Date(ends) < new Date()) return null;
          return ends ?? null;
        })(),
        category_id: p.category_id,
        category_ids: productCategoryIds,
        images: p.images ?? [],
        features: p.features ?? [],
        active: p.active,
        featured: p.featured,
        og_title: (p as any).og_title ?? "",
        og_description: (p as any).og_description ?? "",
        og_image: (p as any).og_image ?? "",
        free_shipping: (p as any).free_shipping ?? false,
        shipping_cost: (p as any).shipping_cost != null ? String((p as any).shipping_cost) : "",
      });

      // Filter out option types that no longer exist globally
      const opts = ((p.product_options ?? []) as { option_type_id: string; position: number }[])
        .filter((o) => validTypeIds.has(o.option_type_id))
        .sort((a, b) => a.position - b.position)
        .map((o) => ({ option_type_id: o.option_type_id, value_ids: [] as string[] }));

      // Detect orphan product_options (type was deleted globally) and clean them up
      const orphanProductOptionTypes = (p.product_options ?? [])
        .filter((o: { option_type_id: string }) => !validTypeIds.has(o.option_type_id))
        .map((o: { option_type_id: string }) => o.option_type_id);
      if (orphanProductOptionTypes.length > 0) {
        await supabase
          .from("product_options")
          .delete()
          .eq("product_id", p.id)
          .in("option_type_id", orphanProductOptionTypes);
      }

      const allValueIdsByType: Record<string, Set<string>> = {};
      const existingVariants: VariantRow[] = [];
      const orphanVariantIds: string[] = [];

      for (const v of (p.product_variants ?? []) as Array<{
        id: string; price: number; stock: number; sku: string | null; image_url: string | null;
        product_variant_values: { option_type_id: string; option_value_id: string }[];
      }>) {
        // A variant is orphan if ANY of its values no longer exist, or any of its types are gone
        const hasOrphan = v.product_variant_values.some(
          (pv) => !validValueIds.has(pv.option_value_id) || !validTypeIds.has(pv.option_type_id),
        );
        if (hasOrphan) {
          orphanVariantIds.push(v.id);
          continue;
        }

        const valueIdsOrdered = opts.map((o) => {
          const match = v.product_variant_values.find((pv) => pv.option_type_id === o.option_type_id);
          return match?.option_value_id ?? "";
        }).filter(Boolean);

        v.product_variant_values.forEach((pv) => {
          allValueIdsByType[pv.option_type_id] ??= new Set();
          allValueIdsByType[pv.option_type_id].add(pv.option_value_id);
        });
        existingVariants.push({
          key: variantKey(valueIdsOrdered),
          id: v.id,
          value_ids: valueIdsOrdered,
          price: String(v.price),
          stock: String(v.stock),
          sku: v.sku ?? "",
          image_url: v.image_url ?? null,
        });
      }

      // Hard-delete orphan variants from DB so they don't reappear
      if (orphanVariantIds.length > 0) {
        await supabase.from("product_variants").delete().in("id", orphanVariantIds);
      }

      const filledOpts = opts.map((o) => ({
        ...o,
        value_ids: Array.from(allValueIdsByType[o.option_type_id] ?? []),
      }));

      setSelectedOptions(filledOpts);
      setVariants(existingVariants);
      setLoading(false);
      const loadedForm = {
        name: p.name,
        slug: p.slug,
        description: p.description ?? "",
        short_description: p.short_description ?? "",
        base_price: String(p.base_price),
        sale_price: (() => {
          const ends = (p as any).sale_ends_at;
          if (ends && new Date(ends) < new Date()) return "";
          return (p as any).sale_price != null ? String((p as any).sale_price) : "";
        })(),
        sale_starts_at: (() => {
          const ends = (p as any).sale_ends_at;
          if (ends && new Date(ends) < new Date()) return null;
          return (p as any).sale_starts_at ?? null;
        })(),
        sale_ends_at: (() => {
          const ends = (p as any).sale_ends_at;
          if (ends && new Date(ends) < new Date()) return null;
          return ends ?? null;
        })(),
        category_id: p.category_id,
        category_ids: productCategoryIds,
        images: p.images ?? [],
        features: p.features ?? [],
        active: p.active,
        featured: p.featured,
        og_title: (p as any).og_title ?? "",
        og_description: (p as any).og_description ?? "",
        og_image: (p as any).og_image ?? "",
        free_shipping: (p as any).free_shipping ?? false,
        shipping_cost: (p as any).shipping_cost != null ? String((p as any).shipping_cost) : "",
      };

      // Defer snapshot to next tick so derived state settles
      setTimeout(() => {
        savedSnapshotRef.current = buildProductSnapshot(loadedForm, filledOpts, existingVariants);
        setSnapshotVersion((n) => n + 1);
      }, 0);
    })();
  }, [id, isNew, authChecking, navigate, reloadKey]);

  // Cartesian — ignore option types that don't have values picked yet,
  // so adding a new (still-empty) option type doesn't wipe existing variants.
  const targetVariants = useMemo<VariantRow[]>(() => {
    const activeOptions = selectedOptions.filter((o) => o.value_ids.length > 0);
    if (activeOptions.length === 0) return [];
    const combos = cartesian(activeOptions.map((o) => o.value_ids));
    return combos.map((combo) => {
      const k = variantKey(combo);
      const existing = variants.find((v) => v.key === k);
      return existing ?? {
        key: k,
        value_ids: combo,
        price: form.base_price || "0",
        stock: "0",
        sku: "",
      };
    });
  }, [selectedOptions, variants, form.base_price]);

  useEffect(() => {
    setVariants((prev) => {
      const next = targetVariants;
      const sameLen = next.length === prev.length;
      const sameKeys = sameLen && next.every((n, i) => n.key === prev[i].key);
      if (sameKeys) return prev;
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(selectedOptions.filter((o) => o.value_ids.length > 0).map((o) => ({ t: o.option_type_id, v: [...o.value_ids].sort() })))]);

  // Collapse all variant groups by default on initial load (per product + grouping change)
  useEffect(() => {
    if (variants.length === 0) return;
    const groupableOptions = selectedOptions.filter((o) => o.value_ids.length > 0);
    const groupTypeId = (groupBy && groupableOptions.find((o) => o.option_type_id === groupBy))
      ? groupBy
      : (groupableOptions[0]?.option_type_id ?? null);
    const sig = `${id ?? "new"}::${groupTypeId ?? "none"}`;
    if (collapseInitRef.current === sig) return;
    if (!groupTypeId) return;
    const ids = optionValues
      .filter((v) => v.option_type_id === groupTypeId)
      .filter((v) => groupableOptions.find((o) => o.option_type_id === groupTypeId)?.value_ids.includes(v.id))
      .map((v) => v.id);
    if (ids.length === 0) return;
    collapseInitRef.current = sig;
    setCollapsedGroups(new Set(ids));
  }, [variants, selectedOptions, optionValues, groupBy, id]);

  // Snapshot for unsaved-changes detection
  const computeSnapshot = () => buildProductSnapshot(form, selectedOptions, variants);
  const currentSnapshot = computeSnapshot();
  const isDirty = savedSnapshotRef.current !== "" && currentSnapshot !== savedSnapshotRef.current;
  // referencing snapshotVersion so React re-renders when ref changes via setSnapshotVersion
  void snapshotVersion;

  // Block in-app navigation while there are unsaved changes; shake the bar instead
  const [shake, setShake] = useState(0);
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
        // Re-push current URL to cancel the back navigation
        window.history.pushState(null, "", window.location.href);
      }
    };
    window.addEventListener("popstate", onPop);
    // Seed an extra entry so back triggers popstate instead of leaving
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

  // Pointer-based drag for option rows (Shopify-style floating card)
  useEffect(() => {
    if (optionDraggingIdx === null) return;
    const handleMove = (e: PointerEvent) => {
      const state = optionDragStateRef.current;
      const list = optionListRef.current;
      if (!state || !list) return;
      const listRect = list.getBoundingClientRect();
      const top = e.clientY - listRect.top - state.grabOffsetY;
      setOptionDragPos({ top, width: state.width, height: state.height, offsetY: state.grabOffsetY });
      // Compute target index from pointer Y vs snapshotted row midpoints (stable, no flicker)
      const centerY = e.clientY;
      let overIdx = 0;
      for (let i = 0; i < state.rowMidsY.length; i++) {
        if (centerY > state.rowMidsY[i]) overIdx = i + 1;
      }
      if (overIdx > state.rowMidsY.length - 1) overIdx = state.rowMidsY.length - 1;
      if (overIdx < 0) overIdx = 0;
      setOptionDragOverIdx(overIdx);
    };
    const handleUp = () => {
      const state = optionDragStateRef.current;
      const targetIdx = optionDragOverIdx;
      optionDragStateRef.current = null;
      setOptionDraggingIdx(null);
      setOptionDragOverIdx(null);
      setOptionDragPos(null);
      if (state && targetIdx !== null && targetIdx !== state.fromIdx) {
        setSelectedOptions((prev) => {
          const next = [...prev];
          const [moved] = next.splice(state.fromIdx, 1);
          next.splice(targetIdx, 0, moved);
          return next;
        });
      }
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [optionDraggingIdx, optionDragOverIdx]);

  const valueLabel = useCallback((valueId: string) => {
    const v = optionValues.find((x) => x.id === valueId);
    if (!v) return { value: "?", hex: null as string | null, image_url: null as string | null, display: "text" as DisplayType };
    const t = optionTypes.find((x) => x.id === v.option_type_id);
    const display: DisplayType = t?.display_type ?? (t?.is_color ? "color" : "text");
    return { value: v.value, hex: v.hex, image_url: v.image_url, display };
  }, [optionValues, optionTypes]);

  const handleImageUpload = async (files: FileList | File[]) => {
    setUploading(true);
    const fileArray = Array.from(files);
    const uploaded: string[] = [];
    for (const file of fileArray) {
      const path = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.]/g, "-")}`;
      const { error } = await supabase.storage.from("product-images").upload(path, file, { contentType: file.type });
      if (error) { toast.error(`Error con ${file.name}`); continue; }
      const { data } = supabase.storage.from("product-images").getPublicUrl(path);
      uploaded.push(data.publicUrl);
    }
    if (uploaded.length) setForm((f) => ({ ...f, images: [...f.images, ...uploaded] }));
    setUploading(false);
  };

  const handleOgImageUpload = async (file: File) => {
    setUploading(true);
    const path = `og/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.]/g, "-")}`;
    const { error } = await supabase.storage.from("product-images").upload(path, file, { contentType: file.type });
    if (error) { toast.error(`Error subiendo imagen: ${error.message}`); setUploading(false); return; }
    const { data } = supabase.storage.from("product-images").getPublicUrl(path);
    setForm((f) => ({ ...f, og_image: data.publicUrl }));
    setUploading(false);
  };

  const reorderImages = (from: number, to: number) => {
    setForm((f) => {
      const next = [...f.images];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return { ...f, images: next };
    });
  };

  const addOption = (typeId: string) => {
    if (selectedOptions.find((o) => o.option_type_id === typeId)) return;
    setSelectedOptions([...selectedOptions, { option_type_id: typeId, value_ids: [] }]);
  };

  const removeOption = (typeId: string) => {
    setSelectedOptions(selectedOptions.filter((o) => o.option_type_id !== typeId));
  };

  const toggleValue = (typeId: string, valueId: string) => {
    setSelectedOptions(selectedOptions.map((o) =>
      o.option_type_id === typeId
        ? { ...o, value_ids: o.value_ids.includes(valueId) ? o.value_ids.filter((v) => v !== valueId) : [...o.value_ids, valueId] }
        : o
    ));
  };

  const updateVariantField = (key: string, field: "price" | "stock" | "sku", value: string) => {
    setVariants((prev) => prev.map((v) => v.key === key ? { ...v, [field]: value } : v));
  };

  const save = async () => {
    if (!form.name.trim()) return toast.error("El nombre es obligatorio");
    if (!form.base_price) return toast.error("El precio base es obligatorio");
    setSaving(true);

    const payload = {
      name: form.name.trim(),
      slug: form.slug || slugify(form.name),
      description: form.description,
      short_description: form.short_description || null,
      base_price: Number(form.base_price),
      sale_price: form.sale_price ? Number(form.sale_price) : null,
      sale_starts_at: form.sale_starts_at,
      sale_ends_at: form.sale_ends_at,
      category_id: form.category_ids[0] ?? form.category_id ?? null,
      images: form.images,
      features: form.features,
      active: form.active,
      featured: form.featured,
      og_title: form.og_title?.trim() || null,
      og_description: form.og_description?.trim() || null,
      og_image: form.og_image?.trim() || null,
      free_shipping: form.free_shipping,
      shipping_cost: form.free_shipping ? 0 : (form.shipping_cost ? Number(form.shipping_cost) : 0),
    };

    let pid = productId;
    if (isNew || !pid) {
      const { data, error } = await supabase.from("products").insert(payload).select("id").single();
      if (error || !data) { toast.error(error?.message ?? "Error al crear"); setSaving(false); return; }
      pid = data.id;
      setProductId(pid);
    } else {
      const { error } = await supabase.from("products").update(payload).eq("id", pid);
      if (error) { toast.error(error.message); setSaving(false); return; }
    }

    // Sync product_categories (many-to-many)
    await supabase.from("product_categories").delete().eq("product_id", pid!);
    if (form.category_ids.length) {
      const rows = form.category_ids.map((cid) => ({ product_id: pid!, category_id: cid }));
      const { error: pcErr } = await supabase.from("product_categories").insert(rows);
      if (pcErr) { toast.error(`Categorías: ${pcErr.message}`); setSaving(false); return; }
    }

    await supabase.from("product_options").delete().eq("product_id", pid);
    if (selectedOptions.length) {
      const opts = selectedOptions.map((o, i) => ({
        product_id: pid!,
        option_type_id: o.option_type_id,
        position: i,
      }));
      const { error: oErr } = await supabase.from("product_options").insert(opts);
      if (oErr) { toast.error(`Opciones: ${oErr.message}`); setSaving(false); return; }
    }

    const { data: existing } = await supabase
      .from("product_variants")
      .select("id, product_variant_values(option_type_id, option_value_id)")
      .eq("product_id", pid);

    const existingMap = new Map<string, string>();
    for (const ev of (existing ?? []) as Array<{ id: string; product_variant_values: { option_value_id: string }[] }>) {
      const key = variantKey(ev.product_variant_values.map((pv) => pv.option_value_id));
      existingMap.set(key, ev.id);
    }

    const targetKeys = new Set(variants.map((v) => v.key));
    const toDelete = Array.from(existingMap.entries()).filter(([k]) => !targetKeys.has(k)).map(([, vid]) => vid);
    if (toDelete.length) {
      await supabase.from("product_variants").delete().in("id", toDelete);
    }

    for (const v of variants) {
      const variantPayload = {
        product_id: pid!,
        price: Number(v.price) || Number(form.base_price) || 0,
        stock: Number(v.stock) || 0,
        sku: v.sku || null,
        color: null as string | null,
        color_hex: null as string | null,
        material: null as string | null,
      };
      v.value_ids.forEach((vid) => {
        const ov = optionValues.find((x) => x.id === vid);
        if (!ov) return;
        const t = optionTypes.find((x) => x.id === ov.option_type_id);
        if (!t) return;
        if (t.is_color) {
          variantPayload.color = ov.value;
          variantPayload.color_hex = ov.hex;
        } else if (t.slug === "material") {
          variantPayload.material = ov.value;
        }
      });

      const existingId = existingMap.get(v.key);
      let variantId = existingId;
      if (existingId) {
        await supabase.from("product_variants").update(variantPayload).eq("id", existingId);
      } else {
        const { data, error } = await supabase.from("product_variants").insert(variantPayload).select("id").single();
        if (error || !data) { toast.error(`Variante: ${error?.message}`); setSaving(false); return; }
        variantId = data.id;
      }

      await supabase.from("product_variant_values").delete().eq("variant_id", variantId!);
      if (v.value_ids.length) {
        const rows = v.value_ids.map((vid) => {
          const ov = optionValues.find((x) => x.id === vid)!;
          return { variant_id: variantId!, option_type_id: ov.option_type_id, option_value_id: vid };
        });
        await supabase.from("product_variant_values").insert(rows);
      }
    }

    setSaving(false);
    toast.success("Producto guardado");
    // Refresh baseline so the floating bar disappears
    savedSnapshotRef.current = computeSnapshot();
    setSnapshotVersion((n) => n + 1);
    if (isNew) { allowNavRef.current = true; navigate(`/admin/products/${pid}`, { replace: true }); setTimeout(() => { allowNavRef.current = false; }, 0); }
  };

  const applyBulkEdit = () => {
    if (!bulkEditField) return;
    const keys = selectedVariantKeys;
    setVariants((prev) =>
      prev.map((v) => (keys.has(v.key) ? { ...v, [bulkEditField]: bulkEditValue } : v)),
    );
    toast.success(`Se actualizaron ${keys.size} variante(s)`);
    setBulkEditField(null);
    setBulkEditValue("");
  };

  const bulkDeleteSelected = () => {
    if (selectedVariantKeys.size === 0) return;
    if (!confirm(`¿Eliminar ${selectedVariantKeys.size} variante(s) seleccionada(s)? Se aplicará al guardar.`)) return;
    setVariants((prev) => prev.filter((v) => !selectedVariantKeys.has(v.key)));
    setSelectedVariantKeys(new Set());
  };

  const deleteProduct = async () => {
    if (!productId) return;
    if (!confirm(`¿Eliminar "${form.name}"? Se borran sus variantes.`)) return;
    await supabase.from("product_variants").delete().eq("product_id", productId);
    await supabase.from("products").delete().eq("id", productId);
    toast.success("Eliminado");
    allowNavRef.current = true; navigate("/admin"); setTimeout(() => { allowNavRef.current = false; }, 0);
  };

  const duplicateProduct = async () => {
    if (!productId) return;
    const newSlug = `${form.slug}-copia-${Date.now().toString().slice(-4)}`;
    const { data, error } = await supabase.from("products").insert({
      name: `${form.name} (copia)`,
      slug: newSlug,
      description: form.description,
      short_description: form.short_description || null,
      base_price: Number(form.base_price),
      category_id: form.category_id,
      images: form.images,
      features: form.features,
      active: false,
      featured: false,
    }).select("id").single();
    if (error || !data) return toast.error(error?.message ?? "Error al duplicar");
    toast.success("Producto duplicado");
    allowNavRef.current = true; navigate(`/admin/products/${data.id}`); setTimeout(() => { allowNavRef.current = false; }, 0);
  };

  if (authChecking || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const availableTypesToAdd = optionTypes.filter((t) => !selectedOptions.find((o) => o.option_type_id === t.id));
  const totalStock = variants.reduce((s, v) => s + (Number(v.stock) || 0), 0);
  const previewUrl = `/p/${form.slug}`;

  return (
    <>
      <SEO title={isNew ? "Nuevo producto" : `Editar · ${form.name || "Producto"}`} />

      <div className="-mx-4 -mt-6 sm:-mx-6 lg:-mx-8 bg-muted/30 min-h-screen">
        <div className="mx-auto w-full max-w-[1240px] px-5 pb-16 pt-5 lg:px-8">
          {/* Page header */}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Button asChild variant="outline" size="icon" className="h-7 w-7 rounded-lg">
              <Link to="/admin?tab=products"><ArrowLeft className="h-3.5 w-3.5" /></Link>
            </Button>
            <Tag className="h-3.5 w-3.5 text-muted-foreground/70" />
            <h1 className="font-display text-[18px] font-semibold tracking-tight">
              {form.name || "Nuevo producto"}
            </h1>
            {form.active ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-0.5 text-[11px] font-medium text-success">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                Activo
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
                Borrador
              </span>
            )}

            <div className="ml-auto flex items-center gap-2">
              {!isNew && (
                <>
                  <Button variant="outline" size="sm" className="h-8" onClick={duplicateProduct}>
                    <Copy className="mr-1.5 h-3.5 w-3.5" /> Duplicar
                  </Button>
                  <Button asChild variant="outline" size="sm" className="h-8">
                    <Link to={previewUrl} target="_blank">
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Previsualizar
                    </Link>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="h-8">
                        Más acciones <ChevronDown className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => navigator.clipboard.writeText(window.location.origin + previewUrl)}>
                        Copiar URL pública
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setForm({ ...form, active: !form.active })}>
                        {form.active ? "Despublicar" : "Publicar"}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={deleteProduct} className="text-destructive">
                        Eliminar producto
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <div className="ml-1 inline-flex">
                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-r-none border-r-0">
                      <ChevronUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-l-none">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            {/* MAIN COLUMN */}
            <div className="flex flex-col gap-4">
              {/* Title + Description */}
              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <Label htmlFor="title" className="mb-1.5 block text-[13px] font-normal text-foreground/80">
                  Título
                </Label>
                <Input
                  id="title"
                  value={form.name}
                  onChange={(e) => setForm({
                    ...form,
                    name: e.target.value,
                    slug: slugTouched ? form.slug : slugify(e.target.value),
                  })}
                  placeholder="p. ej. Sofá Oslo"
                  className="h-9"
                />
                <Label className="mt-4 mb-1.5 block text-[13px] font-normal text-foreground/80">
                  Descripción corta
                </Label>
                <Input
                  value={form.short_description}
                  onChange={(e) => setForm({ ...form, short_description: e.target.value })}
                  placeholder="Una línea para listados y resultados de búsqueda"
                  className="h-9"
                />
                <div className="mt-4 mb-1.5 flex items-center justify-between gap-3">
                  <Label className="block text-[13px] font-normal text-foreground/80">
                    Descripción
                  </Label>
                  <div className="inline-flex rounded-md border bg-background p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => setDescriptionMode("editor")}
                      className={`rounded px-2 py-1 ${descriptionMode === "editor" ? "bg-foreground text-background" : "text-muted-foreground"}`}
                    >
                      Editor
                    </button>
                    <button
                      type="button"
                      onClick={() => setDescriptionMode("html")}
                      className={`rounded px-2 py-1 ${descriptionMode === "html" ? "bg-foreground text-background" : "text-muted-foreground"}`}
                    >
                      HTML
                    </button>
                  </div>
                </div>
                {descriptionMode === "editor" ? (
                  <div className="quill-wrapper rounded-md border bg-background">
                    <ReactQuill
                      theme="snow"
                      value={form.description}
                      onChange={(html) => setForm({ ...form, description: html })}
                      modules={quillModules}
                      placeholder="Describí la pieza — materiales, acabados, historia del diseñador, cuidados…"
                    />
                  </div>
                ) : (
                  <Textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="min-h-[260px] font-mono text-[12.5px]"
                    placeholder="<p>HTML crudo…</p>"
                  />
                )}
              </div>

              {/* Multimedia */}
              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <h3 className="mb-3 flex items-center gap-1.5 text-[13.5px] font-semibold">
                  Multimedia
                  <Info className="h-3 w-3 text-muted-foreground/60" />
                </h3>
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files?.length) handleImageUpload(e.dataTransfer.files);
                  }}
                >
                  {form.images.length === 0 ? (
                    <div className="flex flex-col items-stretch gap-2">
                      <label className="flex aspect-[2/1] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed bg-muted/30 text-center hover:border-foreground/40">
                        {uploading ? <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /> : <ImagePlus className="h-7 w-7 text-muted-foreground" />}
                        <p className="mt-2 text-sm font-medium">Subí o arrastrá imágenes</p>
                        <p className="text-xs text-muted-foreground">PNG, JPG, WEBP · La primera se usa como portada</p>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          disabled={uploading}
                          onChange={(e) => e.target.files && handleImageUpload(e.target.files)}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setPickerMode("images")}
                        className="text-center text-[12.5px] text-primary hover:underline"
                      >
                        O seleccioná de la biblioteca
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
                        {form.images.map((url, i) => (
                          <div
                            key={`${url}-${i}`}
                            draggable
                            onDragStart={() => { dragImageIdx.current = i; }}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (dragImageIdx.current !== null && dragImageIdx.current !== i) {
                                reorderImages(dragImageIdx.current, i);
                              }
                              dragImageIdx.current = null;
                            }}
                            className={cn(
                              "group relative aspect-square overflow-hidden rounded-[10px] border bg-muted",
                              i === 0 && "col-span-2 row-span-2 sm:row-span-2",
                            )}
                          >
                            <img src={url} alt="" className="h-full w-full object-cover" />
                            <div className="absolute left-1.5 top-1.5 grid h-5 w-5 place-items-center rounded bg-foreground/55 text-background opacity-0 transition group-hover:opacity-100">
                              <GripVertical className="h-3 w-3" />
                            </div>
                            <button
                              type="button"
                              onClick={() => setForm({ ...form, images: form.images.filter((_, idx) => idx !== i) })}
                              className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded bg-background/95 text-destructive opacity-0 transition group-hover:opacity-100"
                            >
                              <X className="h-3 w-3" />
                            </button>
                            {i === 0 && (
                              <span className="absolute bottom-1.5 left-1.5 rounded bg-background/95 px-1.5 py-0.5 text-[10px] font-medium">
                                Portada
                              </span>
                            )}
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => setPickerMode("images")}
                          disabled={uploading}
                          className={cn(
                            "flex aspect-square cursor-pointer items-center justify-center rounded-[10px] border-2 border-dashed bg-muted/40 text-2xl text-muted-foreground transition hover:border-foreground/40 hover:text-foreground",
                            uploading && "opacity-50",
                          )}
                        >
                          {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
                        </button>
                      </div>
                      <div className="mt-2.5 flex gap-3 text-[12.5px]">
                        <label className="cursor-pointer text-primary hover:underline">
                          Agregar archivos
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            disabled={uploading}
                            onChange={(e) => e.target.files && handleImageUpload(e.target.files)}
                          />
                        </label>
                        <span className="text-muted-foreground">Arrastrá para reordenar</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Variants — Shopify-style */}
              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-[13.5px] font-semibold">Variantes</h3>
                  {availableTypesToAdd.length > 0 && (
                    <div className="relative">
                      <Button variant="outline" size="sm" className="h-7 rounded-full" onClick={() => setPickerOpenForAdd(!pickerOpenForAdd)}>
                        <Plus className="mr-1 h-3 w-3" /> Agregar variante
                      </Button>
                      {pickerOpenForAdd && (
                        <div className="absolute right-0 top-full z-20 mt-1 w-56 rounded-md border bg-popover p-1 shadow-md">
                          {availableTypesToAdd.map((t) => (
                            <button
                              key={t.id}
                              onClick={() => { addOption(t.id); setPickerOpenForAdd(false); }}
                              className="flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                            >
                              <span>{t.name}</span>
                              {t.is_color && <Badge variant="outline" className="text-[10px]">Color</Badge>}
                            </button>
                          ))}
                          <div className="my-1 h-px bg-border" />
                          <Link
                            to="/admin?tab=options"
                            className="block rounded-sm px-2 py-1.5 text-sm text-primary hover:bg-accent"
                            onClick={() => setPickerOpenForAdd(false)}
                          >
                            + Crear nueva opción
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {selectedOptions.length === 0 ? (
                  <div className="rounded-lg border border-dashed bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground">
                    Este producto no tiene opciones aún. Agregá una para crear variantes (ej. Material, Color).
                  </div>
                ) : (
                  <div ref={optionListRef} className="relative rounded-[10px] border">
                    {(() => {
                      // Compute preview order while dragging: move dragged item to hover position
                      const order = selectedOptions.map((_, i) => i);
                      if (
                        optionDraggingIdx !== null &&
                        optionDragOverIdx !== null &&
                        optionDraggingIdx !== optionDragOverIdx
                      ) {
                        const [m] = order.splice(optionDraggingIdx, 1);
                        order.splice(optionDragOverIdx, 0, m);
                      }
                      return order.map((origIdx, visualIdx) => {
                        const opt = selectedOptions[origIdx];
                        const type = optionTypes.find((t) => t.id === opt.option_type_id);
                        const allValues = optionValues.filter((v) => v.option_type_id === opt.option_type_id);
                        if (!type) return null;
                        const isDragging = optionDraggingIdx === origIdx;
                        return (
                          <div
                            key={opt.option_type_id}
                            ref={(el) => { optionRowRefs.current[opt.option_type_id] = el; }}
                            data-option-row-idx={origIdx}
                            className={cn(
                              "relative flex items-start gap-2.5 px-3.5 py-3 bg-card transition-colors",
                              visualIdx > 0 && "border-t",
                              isDragging && "invisible",
                            )}
                          >
                          <button
                            type="button"
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              const row = optionRowRefs.current[opt.option_type_id];
                              const list = optionListRef.current;
                              if (!row || !list) return;
                              e.preventDefault();
                              const rowRect = row.getBoundingClientRect();
                              const listRect = list.getBoundingClientRect();
                              // Snapshot row midpoints (viewport Y) — stable during drag
                              const rowMidsY = selectedOptions.map((o) => {
                                const el = optionRowRefs.current[o.option_type_id];
                                if (!el) return 0;
                                const r = el.getBoundingClientRect();
                                return r.top + r.height / 2;
                              });
                              optionDragStateRef.current = {
                                fromIdx: origIdx,
                                pointerId: e.pointerId,
                                grabOffsetY: e.clientY - rowRect.top,
                                width: rowRect.width,
                                height: rowRect.height,
                                rowMidsY,
                              };
                              setOptionDraggingIdx(origIdx);
                              setOptionDragOverIdx(origIdx);
                              setOptionDragPos({
                                top: rowRect.top - listRect.top,
                                width: rowRect.width,
                                height: rowRect.height,
                                offsetY: e.clientY - rowRect.top,
                              });
                            }}
                            className="mt-0.5 cursor-grab touch-none rounded p-0.5 text-muted-foreground/60 hover:text-foreground active:cursor-grabbing"
                            aria-label="Reordenar opción"
                          >
                            <GripVertical className="h-4 w-4" />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="mb-1.5 text-[13px] font-semibold">{type.name}</div>
                            <div className="flex flex-wrap gap-1.5">
                              {allValues.length === 0 && (
                                <p className="text-xs text-muted-foreground">
                                  No hay valores para "{type.name}". Crealos en{" "}
                                  <Link to="/admin?tab=options" className="underline">Opciones globales</Link>.
                                </p>
                              )}
                              {allValues.map((v) => {
                                const active = opt.value_ids.includes(v.id);
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() => toggleValue(opt.option_type_id, v.id)}
                                    className={cn(
                                      "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12.5px] transition",
                                      active
                                        ? "bg-muted text-foreground"
                                        : "bg-background text-muted-foreground border border-dashed border-border hover:border-foreground/30 hover:text-foreground",
                                    )}
                                  >
                                    {type.display_type === "color" && v.hex && (
                                      <span className="h-3 w-3 rounded-full border" style={{ background: v.hex }} />
                                    )}
                                    {type.display_type === "image" && v.image_url && (
                                      <img src={v.image_url} alt="" className="h-4 w-4 rounded-sm border object-cover" />
                                    )}
                                    {v.value}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeOption(opt.option_type_id)}
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                      });
                    })()}
                    {availableTypesToAdd.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPickerOpenForAdd(!pickerOpenForAdd)}
                        className="flex w-full items-center gap-2 border-t px-3.5 py-2.5 text-[13px] text-primary hover:bg-muted/30"
                      >
                        <Plus className="h-3.5 w-3.5" /> Agregar otra opción
                      </button>
                    )}

                    {/* Floating drag clone (Shopify-style) */}
                    {optionDraggingIdx !== null && optionDragPos && (() => {
                      const opt = selectedOptions[optionDraggingIdx];
                      if (!opt) return null;
                      const type = optionTypes.find((t) => t.id === opt.option_type_id);
                      const allValues = optionValues.filter((v) => v.option_type_id === opt.option_type_id);
                      if (!type) return null;
                      return (
                        <div
                          className="pointer-events-none absolute left-0 z-20 flex items-start gap-2.5 rounded-[10px] border-2 border-primary bg-card px-3.5 py-3 shadow-[0_14px_32px_-8px_hsl(var(--primary)/0.45)]"
                          style={{ top: optionDragPos.top, width: optionDragPos.width, height: optionDragPos.height }}
                        >
                          <div className="mt-0.5 p-0.5 text-muted-foreground/60">
                            <GripVertical className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="mb-1.5 text-[13px] font-semibold">{type.name}</div>
                            <div className="flex flex-wrap gap-1.5">
                              {allValues.filter((v) => opt.value_ids.includes(v.id)).map((v) => (
                                <span key={v.id} className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1 text-[12.5px]">
                                  {type.display_type === "color" && v.hex && (
                                    <span className="h-3 w-3 rounded-full border" style={{ background: v.hex }} />
                                  )}
                                  {type.display_type === "image" && v.image_url && (
                                    <img src={v.image_url} alt="" className="h-4 w-4 rounded-sm border object-cover" />
                                  )}
                                  {v.value}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {variants.length > 0 && (() => {
                  const groupableOptions = selectedOptions.filter((o) => o.value_ids.length > 0);
                  const groupTypeId = (groupBy && groupableOptions.find((o) => o.option_type_id === groupBy))
                    ? groupBy
                    : (groupableOptions[0]?.option_type_id ?? null);

                  // Filter variants by search query (matches SKU or any option value label)
                  const q = variantSearch.trim().toLowerCase();
                  const filteredVariants = q
                    ? variants.filter((v) => {
                        if ((v.sku ?? "").toLowerCase().includes(q)) return true;
                        return v.value_ids.some((vid) => {
                          const ov = optionValues.find((x) => x.id === vid);
                          return ov ? ov.value.toLowerCase().includes(q) : false;
                        });
                      })
                    : variants;

                  // Build groups
                  type Group = { valueId: string | null; label: { value: string; hex: string | null; image_url: string | null; display: DisplayType }; rows: VariantRow[] };
                  const groups: Group[] = [];
                  if (groupTypeId) {
                    const valuesForType = optionValues
                      .filter((v) => v.option_type_id === groupTypeId)
                      .filter((v) => groupableOptions.find((o) => o.option_type_id === groupTypeId)?.value_ids.includes(v.id));
                    for (const val of valuesForType) {
                      const rows = filteredVariants.filter((vr) => vr.value_ids.includes(val.id));
                      if (rows.length > 0) {
                        groups.push({
                          valueId: val.id,
                          label: { value: val.value, hex: val.hex, image_url: val.image_url, display: optionTypes.find((t) => t.id === groupTypeId)?.display_type ?? "text" },
                          rows,
                        });
                      }
                    }
                  } else {
                    groups.push({ valueId: null, label: { value: "Todas", hex: null, image_url: null, display: "text" }, rows: filteredVariants });
                  }

                  const groupingTypes = groupableOptions
                    .map((o) => optionTypes.find((t) => t.id === o.option_type_id))
                    .filter(Boolean) as OptionType[];

                  const formatRange = (rows: VariantRow[]) => {
                    const prices = rows.map((r) => Number(r.price) || 0);
                    const min = Math.min(...prices);
                    const max = Math.max(...prices);
                    return min === max ? `${min.toFixed(2)}` : `${min.toFixed(2)} - ${max.toFixed(2)}`;
                  };
                  const groupStock = (rows: VariantRow[]) => rows.reduce((s, r) => s + (Number(r.stock) || 0), 0);

                  return (
                    <div className="mt-4">
                      {/* Toolbar: Agrupar por + bulk actions */}
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {groupingTypes.length > 1 && (
                            <>
                              <span className="text-[12.5px] text-muted-foreground">Agrupar por</span>
                              <Select value={groupTypeId ?? ""} onValueChange={(v) => setGroupBy(v)}>
                                <SelectTrigger className="h-7 w-auto gap-1 rounded-full px-3 text-[12.5px]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {groupingTypes.map((t) => (
                                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </>
                          )}
                          {selectedVariantKeys.size > 0 && (
                            <span className="ml-2 text-[12.5px] font-medium">Seleccionados: {selectedVariantKeys.size}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {selectedVariantKeys.size > 0 ? (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 rounded-full text-[12px]"
                                onClick={() => { setBulkEditField("price"); setBulkEditValue(""); }}
                              >
                                Edición masiva
                              </Button>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="outline" size="icon" className="h-7 w-7 rounded-full" aria-label="Más acciones">
                                    <MoreHorizontal className="h-3.5 w-3.5" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                  <DropdownMenuItem onClick={() => { setBulkEditField("price"); setBulkEditValue(""); }}>
                                    Editar precios
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => { setBulkEditField("stock"); setBulkEditValue(""); }}>
                                    Editar cantidades
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => { setBulkEditField("sku"); setBulkEditValue(""); }}>
                                    Editar SKU
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onClick={bulkDeleteSelected} className="text-destructive focus:text-destructive">
                                    Eliminar variantes
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </>
                          ) : variantSearchOpen || variantSearch ? (
                            <div className="relative">
                              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
                              <Input
                                ref={variantSearchInputRef}
                                value={variantSearch}
                                onChange={(e) => setVariantSearch(e.target.value)}
                                onBlur={() => { if (!variantSearch) setVariantSearchOpen(false); }}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") {
                                    setVariantSearch("");
                                    setVariantSearchOpen(false);
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                placeholder="Buscar variantes…"
                                className="h-7 w-56 rounded-full bg-background pl-7 pr-7 text-[12px]"
                              />
                              {variantSearch && (
                                <button
                                  type="button"
                                  onClick={() => { setVariantSearch(""); variantSearchInputRef.current?.focus(); }}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                  aria-label="Limpiar búsqueda"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7 rounded-full"
                              aria-label="Buscar variantes"
                              onClick={() => {
                                setVariantSearchOpen(true);
                                setTimeout(() => variantSearchInputRef.current?.focus(), 0);
                              }}
                            >
                              <Search className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="overflow-hidden rounded-[10px] border">
                        {/* Header */}
                        <div className="grid grid-cols-[36px_44px_1fr_150px_100px] items-center gap-2 bg-muted/40 px-3 py-2 text-[11px] font-medium text-muted-foreground">
                          <div className="flex items-center">
                            <input
                              type="checkbox"
                              className="h-3.5 w-3.5 rounded border-border"
                              checked={variants.length > 0 && selectedVariantKeys.size === variants.length}
                              ref={(el) => {
                                if (el) el.indeterminate = selectedVariantKeys.size > 0 && selectedVariantKeys.size < variants.length;
                              }}
                              onChange={(e) => {
                                setSelectedVariantKeys(e.target.checked ? new Set(variants.map((v) => v.key)) : new Set());
                              }}
                              aria-label="Seleccionar todas las variantes"
                            />
                          </div>
                          <div></div>
                          <div>Variante · <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setCollapsedGroups((c) => c.size === groups.length ? new Set() : new Set(groups.map((g) => g.valueId ?? "all")))}>{collapsedGroups.size === groups.length ? "Expandir todo" : "Contraer todo"}</button></div>
                          <div>Precio</div>
                          <div>Disponible</div>
                        </div>

                        {groups.map((g) => {
                          const gid = g.valueId ?? "all";
                          const collapsed = collapsedGroups.has(gid);
                          const isGrouped = groupTypeId !== null && groups.length > 0 && g.valueId !== null;
                          const allRowsSelected = g.rows.every((r) => selectedVariantKeys.has(r.key));
                          const someRowsSelected = g.rows.some((r) => selectedVariantKeys.has(r.key));
                          return (
                            <div key={gid}>
                              {isGrouped && (
                                <div className="grid grid-cols-[36px_44px_1fr_150px_100px] items-center gap-2 border-t bg-background px-3 py-2.5 hover:bg-muted/20">
                                  <input
                                    type="checkbox"
                                    className="h-3.5 w-3.5 rounded border-border"
                                    checked={allRowsSelected}
                                    ref={(el) => { if (el) el.indeterminate = !allRowsSelected && someRowsSelected; }}
                                    onChange={(e) => {
                                      setSelectedVariantKeys((prev) => {
                                        const next = new Set(prev);
                                        g.rows.forEach((r) => { if (e.target.checked) next.add(r.key); else next.delete(r.key); });
                                        return next;
                                      });
                                    }}
                                  />
                                  {g.label.display === "image" && g.label.image_url ? (
                                    <div className="h-9 w-9 overflow-hidden rounded-md border bg-muted/30">
                                      <img src={g.label.image_url} alt="" className="h-full w-full object-cover" />
                                    </div>
                                  ) : g.label.display === "color" && g.label.hex ? (
                                    <div className="h-9 w-9 rounded-md border" style={{ background: g.label.hex }} />
                                  ) : (
                                    <div className="grid h-9 w-9 place-items-center rounded-md border-[1.5px] border-dashed bg-muted/30 text-primary">
                                      <ImagePlus className="h-4 w-4" />
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setCollapsedGroups((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(gid)) next.delete(gid); else next.add(gid);
                                      return next;
                                    })}
                                    className="flex items-center gap-1.5 text-left"
                                  >
                                    <div>
                                      <div className="text-[13px] font-medium">{g.label.value}</div>
                                      <div className="text-[11.5px] text-muted-foreground">
                                        {g.rows.length} {g.rows.length === 1 ? "variante" : "variantes"}
                                        {collapsed ? <ChevronDown className="ml-1 inline h-3 w-3" /> : <ChevronUp className="ml-1 inline h-3 w-3" />}
                                      </div>
                                    </div>
                                  </button>
                                  <div className="relative">
                                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">$</span>
                                    <Input
                                      readOnly
                                      value={formatRange(g.rows)}
                                      className="h-8 cursor-default bg-muted/30 pl-5 text-[13px]"
                                      tabIndex={-1}
                                    />
                                  </div>
                                  <Input
                                    readOnly
                                    value={groupStock(g.rows)}
                                    className="h-8 cursor-default bg-muted/30 text-[13px]"
                                    tabIndex={-1}
                                  />
                                </div>
                              )}

                              {!collapsed && g.rows.map((v) => {
                                const labels = v.value_ids
                                  .filter((vid) => !isGrouped || vid !== g.valueId)
                                  .map((vid) => valueLabel(vid));
                                const visual =
                                  labels.find((l) => l.display === "image" && l.image_url) ??
                                  labels.find((l) => l.display === "color" && l.hex) ??
                                  null;
                                return (
                                  <div
                                    key={v.key}
                                    role={v.id ? "button" : undefined}
                                    tabIndex={v.id ? 0 : -1}
                                    onClick={(e) => {
                                      if (!v.id) return;
                                      const target = e.target as HTMLElement;
                                      // Ignore clicks on form controls inside the row
                                      if (target.closest("input, button, a, label, select, textarea")) return;
                                      navigate(`/admin/products/${productId}/variants/${v.id}`);
                                    }}
                                    onKeyDown={(e) => {
                                      if (!v.id) return;
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        navigate(`/admin/products/${productId}/variants/${v.id}`);
                                      }
                                    }}
                                    className={cn(
                                      "grid grid-cols-[36px_44px_1fr_150px_100px] items-center gap-2 border-t px-3 py-2 hover:bg-muted/20",
                                      isGrouped && "pl-10",
                                      v.id && "cursor-pointer",
                                    )}
                                  >
                                    <input
                                      type="checkbox"
                                      className="h-3.5 w-3.5 rounded border-border"
                                      checked={selectedVariantKeys.has(v.key)}
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={(e) => {
                                        setSelectedVariantKeys((prev) => {
                                          const next = new Set(prev);
                                          if (e.target.checked) next.add(v.key);
                                          else next.delete(v.key);
                                          return next;
                                        });
                                      }}
                                      aria-label={`Seleccionar variante ${v.key}`}
                                    />
                                    {v.image_url ? (
                                      <div className="h-8 w-8 overflow-hidden rounded-md border bg-muted/30">
                                        <img src={v.image_url} alt="" className="h-full w-full object-cover" />
                                      </div>
                                    ) : visual?.display === "image" && visual.image_url ? (
                                      <div className="h-8 w-8 overflow-hidden rounded-md border bg-muted/30">
                                        <img src={visual.image_url} alt="" className="h-full w-full object-cover" />
                                      </div>
                                    ) : visual?.display === "color" && visual.hex ? (
                                      <div className="h-8 w-8 rounded-md border" style={{ background: visual.hex }} />
                                    ) : (
                                      <div className="grid h-8 w-8 place-items-center rounded-md border-[1.5px] border-dashed bg-muted/30 text-primary">
                                        <ImagePlus className="h-3.5 w-3.5" />
                                      </div>
                                    )}
                                    <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                                      {labels.length === 0 && isGrouped && (
                                        <span className="text-muted-foreground">{g.label.value}</span>
                                      )}
                                      {labels.map((lbl, i) => (
                                        <span key={i} className="inline-flex items-center gap-1 text-foreground">
                                          {lbl.display === "color" && lbl.hex && (
                                            <span className="h-2.5 w-2.5 rounded-full border" style={{ background: lbl.hex }} />
                                          )}
                                          {lbl.display === "image" && lbl.image_url && (
                                            <img src={lbl.image_url} alt="" className="h-3.5 w-3.5 rounded-sm border object-cover" />
                                          )}
                                          {lbl.value}
                                        </span>
                                      ))}
                                    </div>
                                    <div className="relative" onClick={(e) => e.stopPropagation()}>
                                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">$</span>
                                      <Input
                                        type="number"
                                        value={v.price}
                                        onChange={(e) => updateVariantField(v.key, "price", e.target.value)}
                                        className="h-8 pl-5 text-[13px]"
                                      />
                                    </div>
                                    <Input
                                      type="number"
                                      value={v.stock}
                                      onChange={(e) => updateVariantField(v.key, "stock", e.target.value)}
                                      onClick={(e) => e.stopPropagation()}
                                      className="h-8 text-[13px]"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}

                        <div className="border-t bg-muted/20 px-3 py-2.5 text-center text-[12.5px] text-muted-foreground">
                          Inventario total: <span className="font-medium text-foreground">{totalStock} disponibles</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Features */}
              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <h3 className="mb-3 text-[13.5px] font-semibold">Características</h3>
                <div className="space-y-2">
                  {form.features.map((f, i) => (
                    <div key={i} className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-1.5 text-[13px]">
                      <span className="flex-1">{f}</span>
                      <button type="button" onClick={() => setForm({ ...form, features: form.features.filter((_, idx) => idx !== i) })}>
                        <X className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" />
                      </button>
                    </div>
                  ))}
                  <div className="flex gap-2">
                    <Input
                      placeholder="Nueva característica"
                      value={featureInput}
                      onChange={(e) => setFeatureInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (featureInput) { setForm({ ...form, features: [...form.features, featureInput] }); setFeatureInput(""); }
                        }
                      }}
                      className="h-9"
                    />
                    <Button type="button" variant="outline" onClick={() => { if (featureInput) { setForm({ ...form, features: [...form.features, featureInput] }); setFeatureInput(""); } }}>
                      Añadir
                    </Button>
                  </div>
                </div>
              </div>

              {/* Preguntas Frecuentes (FAQ) */}
              <ProductFaqsPanel productId={productId} />

              {/* Open Graph */}
              {(() => {
                const ogTitle = (form.og_title || form.name || "Título del producto").slice(0, 120);
                const ogDesc = (form.og_description || form.short_description || stripHtml(form.description) || "Tu descripción aparecerá acá.").slice(0, 300);
                const ogImg = form.og_image || form.images[0] || "";
                const host = (typeof window !== "undefined" ? window.location.hostname : "muebleloft.com").replace(/^www\./, "");
                return (
                  <div className="rounded-xl border bg-card p-4 shadow-sm">
                    <div className="mb-1 flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-[13.5px] font-semibold">Open Graph</h3>
                        <p className="text-[12px] text-muted-foreground">
                          Cómo se ve este producto al compartirse en redes sociales (Facebook, WhatsApp, etc.)
                        </p>
                      </div>
                      <button onClick={() => setEditingOg(!editingOg)} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Live preview card */}
                    <div className="mt-3 overflow-hidden rounded-[12px] border bg-muted/20">
                      {ogImg ? (
                        <img src={ogImg} alt={ogTitle} className="aspect-[1.91/1] w-full object-cover" />
                      ) : (
                        <div className="grid aspect-[1.91/1] w-full place-items-center bg-muted text-[12px] text-muted-foreground">
                          Subí una imagen para la vista previa
                        </div>
                      )}
                      <div className="border-t bg-background/60 px-3.5 py-2.5">
                        <p className="text-[10.5px] uppercase tracking-[0.18em] text-muted-foreground">{host}</p>
                        <p className="mt-0.5 line-clamp-1 text-[14px] font-semibold">{ogTitle}</p>
                        <p className="mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{ogDesc}</p>
                      </div>
                    </div>

                    {editingOg && (
                      <div className="mt-4 border-t pt-4 space-y-4">
                      {/* Image */}
                      <div>
                        <Label className="text-[12.5px]">Imagen</Label>
                        <div className="mt-1.5 flex items-start gap-3">
                          <div className="h-[72px] w-[120px] shrink-0 overflow-hidden rounded-md border bg-muted/30">
                            {ogImg ? (
                              <img src={ogImg} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <div className="grid h-full w-full place-items-center text-[10px] text-muted-foreground">Sin imagen</div>
                            )}
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <label className="inline-flex h-8 cursor-pointer items-center justify-center rounded-md border bg-background px-3 text-[12.5px] hover:bg-muted">
                              {form.og_image ? "Cambiar" : "Subir"}
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleOgImageUpload(file);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setPickerMode("og")}
                              className="inline-flex h-8 items-center justify-center rounded-md border bg-background px-3 text-[12.5px] hover:bg-muted"
                            >
                              Biblioteca
                            </button>
                            {form.og_image && (
                              <button
                                type="button"
                                onClick={() => setForm({ ...form, og_image: "" })}
                                className="inline-flex h-8 items-center justify-center rounded-md border bg-background px-3 text-[12.5px] text-muted-foreground hover:bg-muted"
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                          Si no subís una, usamos la imagen principal del producto. Recomendado: 1200×630 px.
                        </p>
                      </div>

                      {/* Title */}
                      <div>
                        <Label className="text-[12.5px]">Título</Label>
                        <Input
                          value={form.og_title}
                          onChange={(e) => setForm({ ...form, og_title: e.target.value.slice(0, 120) })}
                          placeholder={form.name || "Título para redes sociales"}
                          maxLength={120}
                          className="mt-1.5"
                        />
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {form.og_title.length} de 120 caracteres usados
                        </p>
                      </div>

                      {/* Description */}
                      <div>
                        <Label className="text-[12.5px]">Descripción</Label>
                        <Textarea
                          rows={3}
                          value={form.og_description}
                          onChange={(e) => setForm({ ...form, og_description: e.target.value.slice(0, 300) })}
                          placeholder={form.short_description || "Descripción que aparecerá al compartir."}
                          maxLength={300}
                          className="mt-1.5"
                        />
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {form.og_description.length} de 300 caracteres usados
                        </p>
                      </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* SEO */}
              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[13.5px] font-semibold">Publicación en motores de búsqueda</h3>
                  <button onClick={() => setEditingSeo(!editingSeo)} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-[13px] text-muted-foreground/80">Mueble Loft</p>
                <p className="my-1.5 break-all text-[12px] text-muted-foreground">
                  muebleloft.com › p › {form.slug || "tu-producto"}
                </p>
                <p className="text-[14px] text-primary">
                  {form.name || "Título del producto"} · Mueble Loft
                </p>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">
                  {form.short_description || stripHtml(form.description) || "Tu descripción aparecerá acá."}
                </p>
                <p className="mt-1.5 text-[13px] text-foreground/80">{formatPrice(Number(form.base_price) || 0)} MXN</p>

                {editingSeo && (
                  <div className="mt-3 space-y-3 rounded-lg border bg-muted/20 p-3.5">
                    <div>
                      <Label className="text-xs">URL handle</Label>
                      <div className="flex items-center gap-1 text-sm">
                        <span className="text-muted-foreground">/p/</span>
                        <Input
                          value={form.slug}
                          onChange={(e) => { setSlugTouched(true); setForm({ ...form, slug: slugify(e.target.value) }); }}
                          className="h-8"
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs">Meta descripción (opcional)</Label>
                      <Textarea
                        rows={2}
                        value={form.short_description}
                        onChange={(e) => setForm({ ...form, short_description: e.target.value })}
                        placeholder="Si está vacío, usamos el inicio de la descripción."
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* SIDEBAR */}
            <aside className="flex flex-col gap-4">
              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <h4 className="mb-2.5 text-[13.5px] font-semibold">Precio</h4>
                <div className="flex items-stretch overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
                  <span className="flex w-10 items-center justify-center border-r bg-muted/40 text-sm text-muted-foreground">$</span>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={(() => {
                      const raw = form.base_price ?? "";
                      if (raw === "" || raw === "-") return raw;
                      const [intPart, decPart] = raw.split(".");
                      const n = parseInt(intPart, 10);
                      const formattedInt = isNaN(n) ? intPart : n.toLocaleString("en-US");
                      return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
                    })()}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/,/g, "").replace(/[^\d.]/g, "");
                      const parts = cleaned.split(".");
                      const normalized = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
                      setForm({ ...form, base_price: normalized });
                    }}
                    placeholder="0"
                    className="h-10 flex-1 rounded-none border-0 text-base font-semibold focus-visible:ring-0 focus-visible:ring-offset-0"
                  />
                </div>
                <p className="mt-1.5 text-[12px] text-muted-foreground">MXN — se usa cuando no hay variantes seleccionadas.</p>

                <div className="mt-4 border-t pt-3">
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={form.sale_price !== ""}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setForm({ ...form, sale_price: form.base_price || "0" });
                        } else {
                          setForm({ ...form, sale_price: "", sale_starts_at: null, sale_ends_at: null });
                        }
                      }}
                    />
                    <span className="text-[13px] font-medium">Precio rebajado</span>
                  </label>

                  {form.sale_price !== "" && (
                    <div className="mt-3 space-y-3">
                      <div className="flex items-stretch overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
                        <span className="flex w-10 items-center justify-center border-r bg-muted/40 text-sm text-muted-foreground">$</span>
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={(() => {
                            const raw = form.sale_price ?? "";
                            if (raw === "" || raw === "-") return raw;
                            const [intPart, decPart] = raw.split(".");
                            const n = parseInt(intPart, 10);
                            const formattedInt = isNaN(n) ? intPart : n.toLocaleString("en-US");
                            return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
                          })()}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/,/g, "").replace(/[^\d.]/g, "");
                            const parts = cleaned.split(".");
                            const normalized = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
                            setForm({ ...form, sale_price: normalized });
                          }}
                          placeholder="0"
                          className="h-10 flex-1 rounded-none border-0 text-base font-semibold focus-visible:ring-0 focus-visible:ring-offset-0"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="mb-1 block text-[11.5px] text-muted-foreground">Inicia</Label>
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                className={cn(
                                  "h-9 w-full justify-start px-2 text-left text-[12.5px] font-normal",
                                  !form.sale_starts_at && "text-muted-foreground",
                                )}
                              >
                                <CalendarIcon className="mr-1.5 h-3.5 w-3.5" />
                                {form.sale_starts_at
                                  ? formatCDMXDay(form.sale_starts_at)
                                  : "Ahora"}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <Calendar
                                mode="single"
                                selected={cdmxDateFromISO(form.sale_starts_at)}
                                onSelect={(d) =>
                                  setForm({ ...form, sale_starts_at: d ? cdmxStartOfDayISO(d) : null })
                                }
                                initialFocus
                                className={cn("p-3 pointer-events-auto")}
                              />
                              {form.sale_starts_at && (
                                <div className="border-t p-2">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="w-full text-[12px]"
                                    onClick={() => setForm({ ...form, sale_starts_at: null })}
                                  >
                                    Limpiar
                                  </Button>
                                </div>
                              )}
                            </PopoverContent>
                          </Popover>
                        </div>

                        <div>
                          <Label className="mb-1 block text-[11.5px] text-muted-foreground">Termina</Label>
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                className={cn(
                                  "h-9 w-full justify-start px-2 text-left text-[12.5px] font-normal",
                                  !form.sale_ends_at && "text-muted-foreground",
                                )}
                              >
                                <CalendarIcon className="mr-1.5 h-3.5 w-3.5" />
                                {form.sale_ends_at
                                  ? formatCDMXDay(form.sale_ends_at)
                                  : "Sin fin"}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <Calendar
                                mode="single"
                                selected={cdmxDateFromISO(form.sale_ends_at)}
                                onSelect={(d) =>
                                  setForm({ ...form, sale_ends_at: d ? cdmxEndOfDayISO(d) : null })
                                }
                                disabled={(date) => {
                                  const start = cdmxDateFromISO(form.sale_starts_at);
                                  return start ? date < start : false;
                                }}
                                initialFocus
                                className={cn("p-3 pointer-events-auto")}
                              />
                              {form.sale_ends_at && (
                                <div className="border-t p-2">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="w-full text-[12px]"
                                    onClick={() => setForm({ ...form, sale_ends_at: null })}
                                  >
                                    Limpiar
                                  </Button>
                                </div>
                              )}
                            </PopoverContent>
                          </Popover>
                        </div>
                      </div>

                      <p className="text-[11.5px] text-muted-foreground">
                        Deja las fechas vacías para activar la promoción inmediatamente y sin caducidad.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <h4 className="mb-2.5 text-[13.5px] font-semibold">Envío</h4>
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox
                    checked={form.free_shipping}
                    onCheckedChange={(checked) =>
                      setForm({ ...form, free_shipping: !!checked, shipping_cost: checked ? "" : form.shipping_cost })
                    }
                  />
                  <span className="text-[13px] font-medium">Envío gratis</span>
                </label>

                {!form.free_shipping && (
                  <div className="mt-3">
                    <Label className="mb-1 block text-[11.5px] text-muted-foreground">Costo de envío</Label>
                    <div className="flex items-stretch overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
                      <span className="flex w-10 items-center justify-center border-r bg-muted/40 text-sm text-muted-foreground">$</span>
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={(() => {
                          const raw = form.shipping_cost ?? "";
                          if (raw === "" || raw === "-") return raw;
                          const [intPart, decPart] = raw.split(".");
                          const n = parseInt(intPart, 10);
                          const formattedInt = isNaN(n) ? intPart : n.toLocaleString("en-US");
                          return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
                        })()}
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/,/g, "").replace(/[^\d.]/g, "");
                          const parts = cleaned.split(".");
                          const normalized = parts.length > 1 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
                          setForm({ ...form, shipping_cost: normalized });
                        }}
                        placeholder="0"
                        className="h-10 flex-1 rounded-none border-0 text-base font-semibold focus-visible:ring-0 focus-visible:ring-offset-0"
                      />
                    </div>
                    <p className="mt-1.5 text-[12px] text-muted-foreground">MXN — costo aplicado en el checkout para este producto.</p>
                  </div>
                )}
              </div>

              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <h4 className="mb-2.5 text-[13.5px] font-semibold">Estado</h4>
                <Select value={form.active ? "active" : "draft"} onValueChange={(v) => setForm({ ...form, active: v === "active" })}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Activo</SelectItem>
                    <SelectItem value="draft">Borrador</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="text-[13.5px] font-semibold">Publicación</h4>
                  <Settings className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-[12.5px] text-foreground/80">
                    Tienda online
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1 text-[12.5px] text-foreground/80">
                    Catálogo público
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between">
                  <Label className="text-[13px] font-normal">Destacado en home</Label>
                  <Switch checked={form.featured} onCheckedChange={(v) => setForm({ ...form, featured: v })} />
                </div>
              </div>

              <div className="rounded-xl border bg-card p-4 shadow-sm">
                <h4 className="mb-2.5 flex items-center gap-1.5 text-[13.5px] font-semibold">
                  Organización del producto
                  <Info className="h-3 w-3 text-muted-foreground/60" />
                </h4>
                <Label className="mb-1.5 block text-[12px] text-muted-foreground">Categorías</Label>
                {categories.length === 0 ? (
                  <p className="text-[12px] text-muted-foreground">No hay categorías. Crealas en el panel "Categorías".</p>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-md border bg-background/50 p-2">
                    {categories.map((c) => {
                      const checked = form.category_ids.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[13px] hover:bg-muted/50"
                        >
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 rounded border-input"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...form.category_ids, c.id]
                                : form.category_ids.filter((id) => id !== c.id);
                              setForm({
                                ...form,
                                category_ids: next,
                                category_id: next[0] ?? null,
                              });
                            }}
                          />
                          <span>{c.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Podés seleccionar varias. El producto aparecerá en cada una.
                </p>
              </div>
            </aside>
          </div>

          {/* Floating unsaved-changes bar */}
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
                    if (isNew) {
                      allowNavRef.current = true;
                      navigate("/admin?tab=products");
                      setTimeout(() => { allowNavRef.current = false; }, 0);
                    } else {
                      // Reset baseline so bar hides immediately while we reload data
                      savedSnapshotRef.current = "";
                      setSnapshotVersion((n) => n + 1);
                      collapseInitRef.current = null;
                      setReloadKey((n) => n + 1);
                    }
                  }}
                  disabled={saving}
                >
                  Descartar
                </Button>
                <Button
                  size="sm"
                  className="h-8 rounded-md bg-[hsl(82_25%_55%)] px-4 text-background hover:bg-[hsl(82_25%_50%)]"
                  onClick={save}
                  disabled={saving}
                >
                  {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
                  Guardar
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={bulkEditField !== null} onOpenChange={(o) => { if (!o) { setBulkEditField(null); setBulkEditValue(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {bulkEditField === "price" && "Editar precios"}
              {bulkEditField === "stock" && "Editar cantidades"}
              {bulkEditField === "sku" && "Editar SKU"}
            </DialogTitle>
            <DialogDescription>
              Se aplicará a {selectedVariantKeys.size} variante(s) seleccionada(s).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="bulk-value">
              {bulkEditField === "price" && "Nuevo precio"}
              {bulkEditField === "stock" && "Nueva cantidad"}
              {bulkEditField === "sku" && "Nuevo SKU"}
            </Label>
            <Input
              id="bulk-value"
              type={bulkEditField === "sku" ? "text" : "number"}
              value={bulkEditValue}
              onChange={(e) => setBulkEditValue(e.target.value)}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setBulkEditField(null); setBulkEditValue(""); }}>
              Cancelar
            </Button>
            <Button onClick={applyBulkEdit}>Aplicar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MediaPickerDialog
        open={pickerMode !== null}
        onOpenChange={(o) => { if (!o) setPickerMode(null); }}
        multiple={pickerMode === "images"}
        activeUrls={pickerMode === "images" ? form.images : pickerMode === "og" && form.og_image ? [form.og_image] : []}
        onSelect={(urls) => {
          if (pickerMode === "images") {
            // Preserve order of currently-active images that remain selected,
            // then append any newly-selected ones.
            const selectedSet = new Set(urls);
            const kept = form.images.filter((u) => selectedSet.has(u));
            const added = urls.filter((u) => !form.images.includes(u));
            setForm((f) => ({ ...f, images: [...kept, ...added] }));
          } else if (pickerMode === "og") {
            setForm((f) => ({ ...f, og_image: urls[0] }));
          }
          setPickerMode(null);
        }}
      />
    </>
  );
};

export default ProductEditPage;
