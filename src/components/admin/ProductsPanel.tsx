import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPrice } from "@/lib/format";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";

type Product = Database["public"]["Tables"]["products"]["Row"];
type Category = Database["public"]["Tables"]["categories"]["Row"];

export const ProductsPanel = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [{ data: p }, { data: c }] = await Promise.all([
      supabase.from("products").select("*").order("created_at", { ascending: false }),
      supabase.from("categories").select("*").order("display_order"),
    ]);
    setProducts((p ?? []) as Product[]);
    setCategories((c ?? []) as Category[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const remove = async (p: Product) => {
    if (!confirm(`¿Eliminar "${p.name}"? Esto borra también sus variantes.`)) return;
    await supabase.from("product_variants").delete().eq("product_id", p.id);
    const { error } = await supabase.from("products").delete().eq("id", p.id);
    if (error) return toast.error(error.message);
    toast.success("Eliminado");
    load();
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl">Productos</h2>
        <Button asChild>
          <Link to="/admin/products/new"><Plus className="mr-1.5 h-4 w-4" /> Nuevo producto</Link>
        </Button>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl border bg-card">
        {loading ? (
          <div className="flex items-center justify-center py-16"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : products.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            Aún no hay productos. <Link to="/admin/products/new" className="text-primary underline">Crear el primero</Link>.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead></TableHead>
                <TableHead>Producto</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Precio</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    {p.images[0] && <img src={p.images[0]} alt="" className="h-12 w-12 rounded object-cover" />}
                  </TableCell>
                  <TableCell>
                    <Link to={`/admin/products/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                    <div className="text-xs text-muted-foreground">/{p.slug}</div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {categories.find((c) => c.id === p.category_id)?.name ?? "—"}
                  </TableCell>
                  <TableCell className="font-semibold">{formatPrice(Number(p.base_price))}</TableCell>
                  <TableCell>
                    {p.active
                      ? <Badge variant="outline" className="border-success/30 bg-success/15 text-success">Activo</Badge>
                      : <Badge variant="outline">Inactivo</Badge>}
                    {p.featured && <Badge variant="outline" className="ml-1 border-primary/30 bg-primary/15 text-primary">★</Badge>}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild size="icon" variant="ghost" title="Editar">
                      <Link to={`/admin/products/${p.id}`}><Pencil className="h-4 w-4" /></Link>
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => remove(p)} title="Eliminar">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
};
