import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Building2, CreditCard, Lock, Loader2, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { clearPendingOrder, getPendingOrder, type PendingOrderItem } from "@/lib/checkout";
import { formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SEO } from "@/components/SEO";
import { Logo } from "@/components/layout/Logo";
import { toast } from "sonner";

const MX_STATES = [
  "Aguascalientes","Baja California","Baja California Sur","Campeche","Chiapas","Chihuahua","Ciudad de México",
  "Coahuila","Colima","Durango","Estado de México","Guanajuato","Guerrero","Hidalgo","Jalisco","Michoacán",
  "Morelos","Nayarit","Nuevo León","Oaxaca","Puebla","Querétaro","Quintana Roo","San Luis Potosí","Sinaloa",
  "Sonora","Tabasco","Tamaulipas","Tlaxcala","Veracruz","Yucatán","Zacatecas",
];

const schema = z.object({
  customer_email: z.string().trim().email("Email inválido").max(255),
  customer_phone: z.string().trim().min(8, "Teléfono inválido").max(20),
  customer_name: z.string().trim().min(2, "Nombre muy corto").max(100),
  shipping_address: z.string().trim().min(5, "Dirección requerida").max(200),
  shipping_city: z.string().trim().min(2).max(80),
  shipping_state: z.string().trim().min(2).max(80),
  shipping_zip: z.string().trim().min(4).max(10),
  shipping_notes: z.string().max(300).optional(),
});

type Bank = {
  bank_name: string;
  account_holder: string;
  account_number: string;
  clabe: string | null;
  reference_instructions: string | null;
};

type PaymentMethod = "mercadopago" | "clip" | "transfer";

const Checkout = () => {
  const navigate = useNavigate();
  const [item, setItem] = useState<PendingOrderItem | null>(null);
  const [bank, setBank] = useState<Bank | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [productShipping, setProductShipping] = useState<{ free: boolean; cost: number } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("mercadopago");

  const [form, setForm] = useState({
    customer_email: "",
    customer_phone: "",
    customer_name: "",
    shipping_address: "",
    shipping_city: "",
    shipping_state: "",
    shipping_zip: "",
    shipping_notes: "",
  });

  useEffect(() => {
    const pending = getPendingOrder();
    if (!pending) {
      navigate("/productos", { replace: true });
      return;
    }
    setItem(pending);
    supabase.from("bank_settings").select("*").eq("active", true).limit(1).maybeSingle()
      .then(({ data }) => setBank(data as Bank | null));
    supabase.from("products").select("free_shipping, shipping_cost").eq("id", pending.productId).maybeSingle()
      .then(({ data }) => {
        if (data) setProductShipping({ free: (data as any).free_shipping, cost: Number((data as any).shipping_cost) || 0 });
      });
  }, [navigate]);

  const subtotal = item ? item.unitPrice * item.quantity : 0;
  const shipping = productShipping?.free ? 0 : (productShipping?.cost ?? 0);
  const total = subtotal + shipping;

  if (!item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }

    setSubmitting(true);
    try {
      // === MERCADO PAGO (redirect to MP-hosted checkout) ===
      if (paymentMethod === "mercadopago") {
        const { data, error } = await supabase.functions.invoke("create-mp-preference", {
          body: {
            ...parsed.data,
            shipping_cost: shipping,
            return_origin: window.location.origin,
            items: [{
              variant_id: item.variantId ?? null,
              product_id: item.productId,
              product_name: item.productName,
              product_image: item.productImage ?? null,
              variant_label: item.variantLabel ?? null,
              quantity: item.quantity,
              unit_price: item.unitPrice,
            }],
          },
        });
        if (error) throw error;
        const url = data?.init_point;
        if (!url) throw new Error("No se recibió URL de pago de Mercado Pago");
        clearPendingOrder();
        window.location.href = url;
        return;
      }

      // === CLIP (redirect) ===
      if (paymentMethod === "clip") {
        const { data, error } = await supabase.functions.invoke("create-clip-checkout", {
          body: {
            ...parsed.data,
            shipping_cost: shipping,
            return_origin: window.location.origin,
            items: [{
              variant_id: item.variantId ?? null,
              product_id: item.productId,
              product_name: item.productName,
              product_image: item.productImage ?? null,
              variant_label: item.variantLabel ?? null,
              quantity: item.quantity,
              unit_price: item.unitPrice,
            }],
          },
        });
        if (error) throw error;
        const url = data?.payment_url;
        if (!url) throw new Error("No se recibió URL de pago del proveedor");
        clearPendingOrder();
        window.location.href = url;
        return;
      }

      // === TRANSFER ===
      const { data: order, error: orderErr } = await supabase
        .from("orders")
        .insert({
          ...parsed.data,
          subtotal,
          shipping_cost: shipping,
          total,
          payment_method: "transfer",
          status: "pending",
        })
        .select()
        .single();
      if (orderErr || !order) throw orderErr ?? new Error("No se pudo crear el pedido");

      const { error: itemErr } = await supabase.from("order_items").insert({
        order_id: order.id,
        variant_id: item.variantId,
        product_id: item.productId,
        product_name: item.productName,
        product_image: item.productImage,
        variant_label: item.variantLabel,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        line_total: subtotal,
      });
      if (itemErr) throw itemErr;

      supabase.functions.invoke("send-order-emails", {
        body: {
          orderId: order.id,
          orderNumber: order.order_number,
          customerName: parsed.data.customer_name,
          customerEmail: parsed.data.customer_email,
          customerPhone: parsed.data.customer_phone,
          shippingAddress: parsed.data.shipping_address,
          shippingCity: parsed.data.shipping_city,
          shippingState: parsed.data.shipping_state,
          shippingZip: parsed.data.shipping_zip,
          paymentMethod: "transfer",
          subtotal,
          shipping,
          total,
          item: {
            name: item.productName,
            image: item.productImage,
            variantLabel: item.variantLabel,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
          },
          bank,
        },
      }).catch((e) => console.warn("Email send failed:", e));

      clearPendingOrder();
      navigate(`/gracias/${order.id}`);
    } catch (err) {
      console.error(err);
      toast.error("No se pudo procesar el pedido. Intenta nuevamente.");
    } finally {
      setSubmitting(false);
    }
  };

  const ctaLabel = paymentMethod === "transfer"
    ? `Confirmar pedido · ${formatPrice(total)}`
    : `Pagar ${formatPrice(total)}`;

  return (
    <>
      <SEO title="Checkout" description="Completa tu compra de forma segura" noIndex />

      <section className="container-page grid gap-10 py-10 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
        <form onSubmit={handleSubmit} className="space-y-10">
          {/* Contacto */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-2xl">Contacto</h2>
              <Link to="/auth" className="text-sm underline underline-offset-4 hover:text-primary">
                Iniciar sesión
              </Link>
            </div>
            <Input
              type="email"
              required
              placeholder="Email"
              value={form.customer_email}
              onChange={(e) => setForm({ ...form, customer_email: e.target.value })}
            />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox /> Enviarme novedades y ofertas por email
            </label>
          </section>

          {/* Dirección de envío */}
          <section className="space-y-3">
            <h2 className="font-display text-2xl">Dirección de envío</h2>

            <div>
              <Label className="text-xs text-muted-foreground">País / Región</Label>
              <Select defaultValue="MX">
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="MX">México</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="Nombre"
                required
                value={form.customer_name.split(" ")[0] ?? ""}
                onChange={(e) => {
                  const last = form.customer_name.split(" ").slice(1).join(" ");
                  setForm({ ...form, customer_name: `${e.target.value} ${last}`.trim() });
                }}
              />
              <Input
                placeholder="Apellidos"
                value={form.customer_name.split(" ").slice(1).join(" ")}
                onChange={(e) => {
                  const first = form.customer_name.split(" ")[0] ?? "";
                  setForm({ ...form, customer_name: `${first} ${e.target.value}`.trim() });
                }}
              />
            </div>

            <Input
              placeholder="Dirección"
              required
              value={form.shipping_address}
              onChange={(e) => setForm({ ...form, shipping_address: e.target.value })}
            />

            <Textarea
              rows={2}
              placeholder="Departamento, interior, referencias (opcional)"
              value={form.shipping_notes}
              onChange={(e) => setForm({ ...form, shipping_notes: e.target.value })}
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                placeholder="Ciudad"
                required
                value={form.shipping_city}
                onChange={(e) => setForm({ ...form, shipping_city: e.target.value })}
              />
              <Select value={form.shipping_state} onValueChange={(v) => setForm({ ...form, shipping_state: v })}>
                <SelectTrigger><SelectValue placeholder="Estado" /></SelectTrigger>
                <SelectContent>
                  {MX_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input
                placeholder="Código postal"
                required
                value={form.shipping_zip}
                onChange={(e) => setForm({ ...form, shipping_zip: e.target.value })}
              />
            </div>

            <Input
              type="tel"
              required
              placeholder="Teléfono"
              value={form.customer_phone}
              onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
            />
          </section>

          {/* Método de envío */}
          <section className="space-y-3">
            <h2 className="font-display text-2xl">Método de envío</h2>
            <div className="rounded-xl border p-4">
              <div className="flex items-center justify-between text-sm">
                <span>Envío gratuito</span>
                <span className="text-muted-foreground">{shipping === 0 ? "Gratis" : formatPrice(shipping)}</span>
              </div>
            </div>
          </section>

          {/* Método de pago */}
          <section className="space-y-3">
            <h2 className="font-display text-2xl">Método de pago</h2>
            <RadioGroup value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as PaymentMethod)} className="space-y-3">
              <PaymentOption
                value="mercadopago"
                selected={paymentMethod === "mercadopago"}
                icon={<Wallet className="h-4 w-4 text-primary" />}
                title="Tarjeta de crédito o débito (Mercado Pago)"
                description="Paga con tarjeta directamente aquí. Si tu tarjeta lo permite, podrás elegir meses sin intereses."
              />
              <PaymentOption
                value="clip"
                selected={paymentMethod === "clip"}
                icon={<CreditCard className="h-4 w-4 text-primary" />}
                title="Clip"
                description="Paga con tarjeta de crédito o débito en el portal de Clip."
              />
              <PaymentOption
                value="transfer"
                selected={paymentMethod === "transfer"}
                icon={<Building2 className="h-4 w-4 text-primary" />}
                title="Transferencia bancaria"
                description="Al confirmar te mostraremos los datos bancarios para realizar la transferencia."
              />
            </RadioGroup>
          </section>

          <Button type="submit" size="lg" className="w-full rounded-full" disabled={submitting}>
            {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}
            Realizar pedido · {formatPrice(total)}
          </Button>
        </form>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border bg-card p-6 shadow-card-soft">
            <h3 className="font-display text-lg">Tu pedido</h3>
            <div className="mt-5 flex gap-4 border-b pb-5">
              <div className="relative">
                <img src={item.productImage} alt={item.productName} className="h-20 w-20 rounded-md object-cover" />
                <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1.5 text-xs font-medium text-background">
                  {item.quantity}
                </span>
              </div>
              <div className="flex-1">
                <p className="font-medium leading-tight">{item.productName}</p>
                <p className="text-xs text-muted-foreground">{item.variantLabel}</p>
              </div>
              <p className="text-sm font-semibold">{formatPrice(subtotal)}</p>
            </div>
            <dl className="mt-5 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{formatPrice(subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Envío</dt><dd>{shipping === 0 ? "Gratis" : formatPrice(shipping)}</dd></div>
              <div className="mt-3 flex justify-between border-t pt-3 text-base font-semibold"><dt>Total</dt><dd className="text-primary">{formatPrice(total)}</dd></div>
            </dl>
          </div>
        </aside>
      </section>
    </>
  );
};

function PaymentOption({ value, selected, icon, title, description }: {
  value: string; selected: boolean; icon: React.ReactNode; title: string; description: string;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${selected ? "border-2 border-primary bg-primary/5" : "hover:border-primary/40"}`}>
      <RadioGroupItem value={value} className="mt-1" />
      <div className="flex-1">
        <div className="flex items-center gap-2 font-medium">{icon} {title}</div>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
    </label>
  );
}

export default Checkout;
