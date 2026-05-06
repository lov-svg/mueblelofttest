import { useEffect, useState } from "react";
import { Loader2, ShoppingBag, FileText, Truck, Trash2 } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPrice, formatDate } from "@/lib/format";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";

type Order = Database["public"]["Tables"]["orders"]["Row"];
type OrderItem = Database["public"]["Tables"]["order_items"]["Row"];
type OrderStatus = Database["public"]["Enums"]["order_status"];

const statusColors: Record<OrderStatus, string> = {
  pending: "bg-warning/15 text-warning border-warning/30",
  paid: "bg-primary/15 text-primary border-primary/30",
  shipped: "bg-blue-500/15 text-blue-600 border-blue-500/30",
  delivered: "bg-success/15 text-success border-success/30",
  cancelled: "bg-destructive/15 text-destructive border-destructive/30",
};

const statusLabel: Record<OrderStatus, string> = {
  pending: "Pendiente", paid: "Pagado", shipped: "Enviado",
  delivered: "Entregado", cancelled: "Cancelado",
};

export const OrdersPanel = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [tracking, setTracking] = useState("");
  const [toDelete, setToDelete] = useState<Order | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase.from("orders").select("*").order("created_at", { ascending: false });
    setOrders((data ?? []) as Order[]);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const updateStatus = async (id: string, status: OrderStatus) => {
    const { error } = await supabase.from("orders").update({ status }).eq("id", id);
    if (error) return toast.error("No se pudo actualizar");
    toast.success("Pedido actualizado");
    load();
    if (selected?.id === id) setSelected({ ...selected, status });
  };

  const openDetail = async (o: Order) => {
    setSelected(o);
    setTracking(o.tracking_number ?? "");
    setProofUrl(null);
    const { data: itemData } = await supabase.from("order_items").select("*").eq("order_id", o.id);
    setItems((itemData ?? []) as OrderItem[]);
    if (o.transfer_proof_url) {
      const { data } = await supabase.storage.from("transfer-proofs").createSignedUrl(o.transfer_proof_url, 3600);
      setProofUrl(data?.signedUrl ?? null);
    }
  };

  const saveTracking = async () => {
    if (!selected) return;
    const { error } = await supabase.from("orders").update({ tracking_number: tracking || null }).eq("id", selected.id);
    if (error) return toast.error("No se pudo guardar");
    toast.success("Tracking guardado");
    load();
  };

  const deleteOrder = async () => {
    if (!toDelete) return;
    setDeleting(true);
    await supabase.from("order_items").delete().eq("order_id", toDelete.id);
    const { error } = await supabase.from("orders").delete().eq("id", toDelete.id);
    setDeleting(false);
    if (error) return toast.error("No se pudo eliminar el pedido");
    toast.success("Pedido eliminado");
    if (selected?.id === toDelete.id) setSelected(null);
    setToDelete(null);
    load();
  };

  const pending = orders.filter((o) => o.status === "pending").length;
  const totalSales = orders
    .filter((o) => o.status !== "pending" && o.status !== "cancelled")
    .reduce((s, o) => s + Number(o.total), 0);

  return (
    <>
      <h2 className="font-display text-2xl">Pedidos</h2>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Pendientes</p>
          <p className="mt-2 font-display text-3xl">{pending}</p>
        </div>
        <div className="rounded-xl border bg-card p-5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Total pedidos</p>
          <p className="mt-2 font-display text-3xl">{orders.length}</p>
        </div>
        <div className="rounded-xl border bg-card p-5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Ventas confirmadas</p>
          <p className="mt-2 font-display text-3xl text-primary">{formatPrice(totalSales)}</p>
        </div>
      </div>

      <div className="mt-8 overflow-hidden rounded-xl border bg-card">
        {loading ? (
          <div className="flex items-center justify-center py-16"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : orders.length === 0 ? (
          <div className="py-16 text-center text-muted-foreground">
            <ShoppingBag className="mx-auto mb-3 h-8 w-8" /> Aún no hay pedidos.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pedido</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Pago</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id} className="cursor-pointer" onClick={() => openDetail(o)}>
                  <TableCell className="font-mono text-xs">{o.order_number}</TableCell>
                  <TableCell>
                    <div className="font-medium">{o.customer_name}</div>
                    <div className="text-xs text-muted-foreground">{o.customer_email}</div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{formatDate(o.created_at)}</TableCell>
                  <TableCell className="font-semibold">{formatPrice(Number(o.total))}</TableCell>
                  <TableCell className="text-xs uppercase">{o.payment_method}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Select value={o.status} onValueChange={(v) => updateStatus(o.id, v as OrderStatus)}>
                      <SelectTrigger className="w-[140px]">
                        <SelectValue>
                          <Badge variant="outline" className={statusColors[o.status]}>{statusLabel[o.status]}</Badge>
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(statusLabel) as OrderStatus[]).map((s) => (
                          <SelectItem key={s} value={s}>{statusLabel[s]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openDetail(o)}>Ver</Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setToDelete(o)}
                        title="Eliminar pedido"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Detail modal */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-3">
                  <span className="font-mono text-base">{selected.order_number}</span>
                  <Badge variant="outline" className={statusColors[selected.status]}>{statusLabel[selected.status]}</Badge>
                </DialogTitle>
              </DialogHeader>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Cliente</p>
                  <p className="mt-1 font-medium">{selected.customer_name}</p>
                  <p className="text-sm text-muted-foreground">{selected.customer_email}</p>
                  <p className="text-sm text-muted-foreground">{selected.customer_phone}</p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">Envío</p>
                  <p className="mt-1 text-sm">{selected.shipping_address}</p>
                  <p className="text-sm">{selected.shipping_city}, {selected.shipping_state} {selected.shipping_zip}</p>
                  {selected.shipping_notes && <p className="mt-1 text-xs text-muted-foreground">Ref: {selected.shipping_notes}</p>}
                </div>
              </div>

              <div className="rounded-lg border">
                <div className="border-b bg-muted/30 px-4 py-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Productos</div>
                {items.map((it) => (
                  <div key={it.id} className="flex items-center gap-3 border-b p-3 last:border-b-0">
                    {it.product_image && <img src={it.product_image} alt="" className="h-14 w-14 rounded object-cover" />}
                    <div className="flex-1">
                      <p className="text-sm font-medium">{it.product_name}</p>
                      <p className="text-xs text-muted-foreground">{it.variant_label} · x{it.quantity}</p>
                    </div>
                    <p className="text-sm font-semibold">{formatPrice(Number(it.line_total))}</p>
                  </div>
                ))}
                <div className="space-y-1 px-4 py-3 text-sm">
                  <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>{formatPrice(Number(selected.subtotal))}</span></div>
                  <div className="flex justify-between text-muted-foreground"><span>Envío</span><span>{Number(selected.shipping_cost) === 0 ? "Gratis" : formatPrice(Number(selected.shipping_cost))}</span></div>
                  <div className="flex justify-between border-t pt-2 font-semibold"><span>Total</span><span className="text-primary">{formatPrice(Number(selected.total))}</span></div>
                </div>
              </div>

              <div>
                <p className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
                  <FileText className="h-3.5 w-3.5" /> Comprobante de transferencia
                </p>
                {proofUrl ? (
                  <a href={proofUrl} target="_blank" rel="noreferrer" className="text-sm text-primary underline">
                    Abrir comprobante en nueva pestaña
                  </a>
                ) : (
                  <p className="text-sm text-muted-foreground">El cliente aún no envió comprobante.</p>
                )}
              </div>

              <div>
                <Label htmlFor="tracking" className="flex items-center gap-2">
                  <Truck className="h-4 w-4" /> Número de tracking
                </Label>
                <div className="mt-2 flex gap-2">
                  <Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Ej: ABC123456789" />
                  <Button onClick={saveTracking}>Guardar</Button>
                </div>
              </div>

              <div className="flex justify-end border-t pt-4">
                <Button variant="destructive" size="sm" onClick={() => setToDelete(selected)}>
                  <Trash2 className="mr-2 h-4 w-4" /> Eliminar pedido
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar pedido?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará el pedido <span className="font-mono">{toDelete?.order_number}</span> y sus productos asociados. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); deleteOrder(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
