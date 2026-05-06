import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Search, Upload, X, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { listMediaAssets, uploadMediaAsset, type MediaAsset } from "@/lib/media";
import { withImageWidth } from "@/lib/productImages";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  multiple?: boolean;
  onSelect: (urls: string[]) => void;
  /** URLs already in use by the current entity — preselected when opening */
  activeUrls?: string[];
};

export const MediaPickerDialog = ({ open, onOpenChange, multiple = false, onSelect, activeUrls = [] }: Props) => {
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    listMediaAssets()
      .then((list) => {
        setAssets(list);
        // Preselect assets whose URL is already active in the entity
        const activeSet = new Set(activeUrls);
        const preIds = list.filter((a) => activeSet.has(a.url)).map((a) => a.id);
        setSelected(preIds);
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter((a) => (a.original_filename ?? a.filename).toLowerCase().includes(q));
  }, [assets, query]);

  const toggle = (id: string) => {
    if (multiple) {
      setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    } else {
      setSelected([id]);
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    const uploaded: MediaAsset[] = [];
    for (const f of Array.from(files)) {
      try {
        const asset = await uploadMediaAsset(f);
        uploaded.push(asset);
      } catch (e: any) {
        toast.error(`Error subiendo ${f.name}: ${e.message}`);
      }
    }
    if (uploaded.length) {
      setAssets((curr) => [...uploaded, ...curr]);
      setSelected((s) => (multiple ? [...uploaded.map((u) => u.id), ...s] : [uploaded[0].id]));
      toast.success(`${uploaded.length} archivo(s) subido(s)`);
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const confirm = () => {
    const urls = selected
      .map((id) => assets.find((a) => a.id === id)?.url)
      .filter((u): u is string => !!u);
    if (urls.length === 0) {
      toast.error("Seleccioná al menos un archivo");
      return;
    }
    onSelect(urls);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex h-[92vh] w-[95vw] max-w-6xl flex-col bg-white p-0 sm:rounded-xl",
          dragOver && "ring-2 ring-primary",
        )}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={(e) => {
          // Only clear when leaving the dialog itself, not children
          if (e.currentTarget === e.target) setDragOver(false);
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files?.length) {
            e.preventDefault();
            setDragOver(false);
            handleUpload(e.dataTransfer.files);
          }
        }}
      >
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>Seleccionar archivo</DialogTitle>
        </DialogHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-hidden px-6 py-4">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar archivos"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
            />
          </div>

          {/* Dropzone compacta tipo Shopify */}
          <div
            className={cn(
              "flex flex-row items-center justify-center gap-3 rounded-lg border-2 border-dashed border-border bg-muted/30 px-4 py-7 text-center transition",
              dragOver && "border-primary bg-primary/10",
            )}
          >
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              Agregar multimedia
            </Button>
            <p className="text-sm text-muted-foreground">
              {dragOver ? "Soltá los archivos para subirlos" : "Arrastrá y soltá imágenes aquí"}
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handleUpload(e.target.files)}
            />
          </div>

          <div className="relative flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex h-40 items-center justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex h-40 flex-col items-center justify-center gap-1 text-sm text-muted-foreground">
                <Upload className="h-6 w-6 opacity-50" />
                <p>Arrastrá y soltá archivos aquí</p>
                <p className="text-xs">o usá "Agregar multimedia"</p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3 p-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7">
                {filtered.map((a) => {
                  const isSel = selected.includes(a.id);
                  const original = a.original_filename ?? a.filename;
                  const dot = original.lastIndexOf(".");
                  const baseName = dot > 0 ? original.slice(0, dot) : original;
                  const ext =
                    dot > 0
                      ? original.slice(dot + 1).toUpperCase()
                      : (a.mime_type.split("/")[1] ?? "").toUpperCase();
                  return (
                    <button
                      type="button"
                      key={a.id}
                      onClick={() => toggle(a.id)}
                      className={cn(
                        "group flex flex-col gap-1.5 rounded-lg border border-transparent p-2 text-left transition",
                        isSel ? "bg-[#f1f1f1]" : "bg-white hover:bg-[#f7f7f7]",
                      )}
                      title={original}
                    >
                      <div className="relative aspect-square overflow-hidden rounded-md bg-muted">
                        <img
                          src={withImageWidth(a.url, 300)}
                          alt={a.alt_text ?? original}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                        {isSel && (
                          <div className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-primary text-primary-foreground">
                            <Check className="h-3 w-3" />
                          </div>
                        )}
                      </div>
                      <div className="px-0.5 text-center">
                        <p className="truncate text-xs font-medium text-foreground">{baseName}</p>
                        <p className="text-[10px] uppercase text-muted-foreground">{ext}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="border-t px-6 py-4">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            <X className="mr-1 h-4 w-4" /> Cancelar
          </Button>
          <Button onClick={confirm} disabled={selected.length === 0}>
            Seleccionar{selected.length > 1 ? ` (${selected.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
