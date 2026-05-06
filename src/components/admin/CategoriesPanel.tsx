import { useEffect, useState } from "react";
import { Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";

type Category = Database["public"]["Tables"]["categories"]["Row"];

type Form = {
  id?: string; name: string; slug: string;
  description: string; image_url: string; display_order: string;
  visible_in_nav: boolean;
};

const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const empty: Form = { name: "", slug: "", description: "", image_url: "", display_order: "0", visible_in_nav: true };

export const CategoriesPanel = () => {
  const [items, setItems] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Form | null>(null);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase.from("categories").select("*").order("display_order");
    setItems((data ?? []) as Category[]);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!editing) return;
    if (!editing.name) return toast.error("Nombre requerido");
    const payload = {
      name: editing.name,
      slug: editing.slug || slugify(editing.name),
      description: editing.description || null,
      image_url: editing.image_url || null,
      display_order: Number(editing.display_order) || 0,
      visible_in_nav: editing.visible_in_nav,
    };
    const { error } = editing.id
      ? await supabase.from("categories").update(payload).eq("id", editing.id)
      : await supabase.from("categories").insert(payload);
    if (error) return toast.error(error.message);
    toast.success("Guardado");
    setEditing(null);
    load();
  };

  const toggleVisible = async (c: Category) => {
    const next = !(c as any).visible_in_nav;
    const { error } = await supabase.from("categories").update({ visible_in_nav: next }).eq("id", c.id);
    if (error) return toast.error(error.message);
    setItems((prev) => prev.map((x) => x.id === c.id ? { ...x, visible_in_nav: next } as Category : x));
  };

  const remove = async (c: Category) => {
    if (!confirm(`¿Eliminar categoría "${c.name}"?`)) return;
    const { error } = await supabase.from("categories").delete().eq("id", c.id);
    if (error) return toast.error(error.message);
    load();
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl">Categorías</h2>
        <Button onClick={() => setEditing({ ...empty })}><Plus className="mr-1.5 h-4 w-4" /> Nueva</Button>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl border bg-card">
        {loading ? (
          <div className="flex items-center justify-center py-16"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Orden</TableHead>
                <TableHead>Nombre</TableHead>
                <TableHead>Slug</TableHead>
                <TableHead>En menú</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>{c.display_order}</TableCell>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">/{c.slug}</TableCell>
                  <TableCell>
                    <Switch
                      checked={(c as any).visible_in_nav ?? true}
                      onCheckedChange={() => toggleVisible(c)}
                      aria-label="Visible en menú"
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" onClick={() => setEditing({
                      id: c.id, name: c.name, slug: c.slug,
                      description: c.description ?? "", image_url: c.image_url ?? "",
                      display_order: String(c.display_order),
                      visible_in_nav: (c as any).visible_in_nav ?? true,
                    })}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => remove(c)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          {editing && (
            <>
              <DialogHeader><DialogTitle>{editing.id ? "Editar" : "Nueva"} categoría</DialogTitle></DialogHeader>
              <div className="grid gap-3">
                <div><Label>Nombre</Label><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value, slug: editing.slug || slugify(e.target.value) })} /></div>
                <div><Label>Slug</Label><Input value={editing.slug} onChange={(e) => setEditing({ ...editing, slug: slugify(e.target.value) })} /></div>
                <div><Label>Descripción</Label><Textarea rows={2} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
                <div><Label>Imagen URL</Label><Input value={editing.image_url} onChange={(e) => setEditing({ ...editing, image_url: e.target.value })} /></div>
                <div><Label>Orden</Label><Input type="number" value={editing.display_order} onChange={(e) => setEditing({ ...editing, display_order: e.target.value })} /></div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <Label className="text-sm">Mostrar en menú</Label>
                    <p className="text-xs text-muted-foreground">Aparecerá como enlace en la barra de navegación</p>
                  </div>
                  <Switch
                    checked={editing.visible_in_nav}
                    onCheckedChange={(v) => setEditing({ ...editing, visible_in_nav: v })}
                  />
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
                <Button onClick={save}>Guardar</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};
