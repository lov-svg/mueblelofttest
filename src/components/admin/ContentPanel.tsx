import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Upload, Trash2, Search, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  countReferences, deleteMediaAssets, formatBytes, listMediaAssets,
  uploadMediaAsset, type MediaAsset,
} from "@/lib/media";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { withImageWidth } from "@/lib/productImages";

export const ContentPanel = () => {
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [refCounts, setRefCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const [confirmHasRefs, setConfirmHasRefs] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = async () => {
    setLoading(true);
    try {
      const list = await listMediaAssets();
      setAssets(list);
      const counts = await countReferences(list.map((a) => a.id));
      setRefCounts(counts);
    } catch (e: any) {
      toast.error(e.message);
    }
    setLoading(false);
  };

  useEffect(() => { reload(); }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter((a) => a.filename.toLowerCase().includes(q) || (a.alt_text ?? "").toLowerCase().includes(q));
  }, [assets, query]);

  const toggle = (id: string) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleAll = () => {
    if (selected.size === filtered.length) setSelected(new Set());
    else setSelected(new Set(filtered.map((a) => a.id)));
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    let ok = 0;
    for (const f of Array.from(files)) {
      try { await uploadMediaAsset(f); ok++; }
      catch (e: any) { toast.error(`Error con ${f.name}: ${e.message}`); }
    }
    if (ok) toast.success(`${ok} archivo(s) subido(s)`);
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    await reload();
  };

  const askDelete = (ids: string[]) => {
    const hasRefs = ids.some((id) => (refCounts[id] ?? 0) > 0);
    setConfirmHasRefs(hasRefs);
    setConfirmIds(ids);
  };

  const doDelete = async (force: boolean) => {
    if (!confirmIds) return;
    const res = await deleteMediaAssets(confirmIds, force);
    if (!res.ok) {
      toast.error("Hay imágenes en uso. Activá 'Eliminar de todos modos'.");
      return;
    }
    toast.success("Eliminado");
    setSelected(new Set());
    setConfirmIds(null);
    await reload();
  };

  const updateAlt = async (id: string, alt: string) => {
    setAssets((a) => a.map((x) => (x.id === id ? { ...x, alt_text: alt } : x)));
    const { error } = await supabase.from("media_assets").update({ alt_text: alt }).eq("id", id);
    if (error) toast.error(error.message);
  };

  const allChecked = filtered.length > 0 && selected.size === filtered.length;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Archivos</h2>
          <p className="text-sm text-muted-foreground">
            Biblioteca de imágenes reutilizable en productos, variantes y opciones.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {selected.size > 0 && (
            <Button variant="destructive" size="sm" onClick={() => askDelete(Array.from(selected))}>
              <Trash2 className="mr-1 h-4 w-4" /> Eliminar ({selected.size})
            </Button>
          )}
          <Button size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            Subir archivos
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
        </div>
      </header>

      <div className="relative max-w-sm">
        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Buscar por nombre o texto alternativo"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-8"
        />
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2.5">
                <Checkbox checked={allChecked} onCheckedChange={toggleAll} />
              </th>
              <th className="w-16 px-3 py-2.5"></th>
              <th className="px-3 py-2.5">Nombre del archivo</th>
              <th className="px-3 py-2.5">Texto alternativo</th>
              <th className="px-3 py-2.5">Añadido</th>
              <th className="px-3 py-2.5">Tamaño</th>
              <th className="px-3 py-2.5">Referencias</th>
              <th className="w-10 px-3 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="py-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /></td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={8} className="py-10 text-center text-muted-foreground">Sin archivos. Subí el primero.</td></tr>
            ) : filtered.map((a) => {
              const refs = refCounts[a.id] ?? 0;
              const isSel = selected.has(a.id);
              return (
                <tr key={a.id} className={cn("border-t hover:bg-muted/30", isSel && "bg-primary/5")}>
                  <td className="px-3 py-2"><Checkbox checked={isSel} onCheckedChange={() => toggle(a.id)} /></td>
                  <td className="px-3 py-2">
                    <div className="h-10 w-10 overflow-hidden rounded border bg-muted">
                      <img src={withImageWidth(a.url, 80)} alt={a.alt_text ?? a.filename} className="h-full w-full object-cover" loading="lazy" />
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium truncate max-w-[260px]" title={a.original_filename ?? a.filename}>
                      {a.original_filename ?? a.filename}
                    </div>
                    <div className="text-xs text-muted-foreground truncate max-w-[260px]" title={a.filename}>
                      {a.mime_type}{a.width && a.height ? ` · ${a.width}×${a.height}` : ""} · {a.filename}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <Input
                      defaultValue={a.alt_text ?? ""}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== (a.alt_text ?? "")) updateAlt(a.id, v);
                      }}
                      placeholder="—"
                      className="h-8 max-w-[220px]"
                    />
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {new Date(a.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{formatBytes(a.size_bytes)}</td>
                  <td className="px-3 py-2">
                    {refs > 0 ? (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {refs} {refs === 1 ? "uso" : "usos"}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">Sin uso</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <a href={a.url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AlertDialog open={!!confirmIds} onOpenChange={(o) => !o && setConfirmIds(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar {confirmIds?.length} archivo(s)</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmHasRefs
                ? "Algunos archivos están en uso. Si los eliminás, también se quitarán de los productos, variantes u opciones donde aparecen."
                : "Esta acción no se puede deshacer."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); doDelete(confirmHasRefs); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {confirmHasRefs ? "Eliminar de todos modos" : "Eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
