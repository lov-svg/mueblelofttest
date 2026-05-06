import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { CheckCircle2, XCircle, Clock, ArrowRight, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import { formatPrice } from "@/lib/format";

type Variant = "exito" | "fallido" | "pendiente";

const COPY: Record<Variant, { title: string; subtitle: string; icon: typeof CheckCircle2; tone: string }> = {
  exito: {
    title: "¡Pago confirmado!",
    subtitle: "Recibimos tu pago correctamente. En breve te enviaremos los detalles por email.",
    icon: CheckCircle2,
    tone: "text-emerald-600",
  },
  fallido: {
    title: "El pago no se completó",
    subtitle: "No pudimos procesar tu pago. Podés intentarlo nuevamente o usar otro método.",
    icon: XCircle,
    tone: "text-destructive",
  },
  pendiente: {
    title: "Pago en revisión",
    subtitle: "Tu pago está siendo procesado. Te avisaremos por email cuando se confirme.",
    icon: Clock,
    tone: "text-amber-600",
  },
};

export default function PaymentResult({ variant }: { variant: Variant }) {
  const [params] = useSearchParams();
  const orderId = params.get("order");
  const [order, setOrder] = useState<{ order_number: string; total: number; status: string } | null>(null);
  const [loading, setLoading] = useState(!!orderId);

  useEffect(() => {
    if (!orderId) return;
    supabase.from("orders").select("order_number,total,status").eq("id", orderId).maybeSingle()
      .then(({ data }) => {
        if (data) setOrder({ order_number: data.order_number, total: Number(data.total), status: data.status });
        setLoading(false);
      });
  }, [orderId]);

  const { title, subtitle, icon: Icon, tone } = COPY[variant];

  return (
    <>
      <SEO title={title} description={subtitle} noIndex />
      <section className="container-page flex min-h-[60vh] flex-col items-center justify-center py-16 text-center">
        <Icon className={`h-16 w-16 ${tone}`} strokeWidth={1.5} />
        <h1 className="mt-6 font-display text-3xl sm:text-4xl">{title}</h1>
        <p className="mt-3 max-w-md text-muted-foreground">{subtitle}</p>

        {loading && <Loader2 className="mt-8 h-5 w-5 animate-spin text-muted-foreground" />}

        {order && (
          <div className="mt-8 rounded-2xl border bg-card px-8 py-5 shadow-card-soft">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Pedido</p>
            <p className="mt-1 font-mono text-lg font-semibold">{order.order_number}</p>
            <p className="mt-3 text-sm text-muted-foreground">
              Total: <span className="font-semibold text-foreground">{formatPrice(order.total)}</span>
            </p>
          </div>
        )}

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          {variant === "exito" && orderId && (
            <Button asChild size="lg" className="rounded-full">
              <Link to={`/gracias/${orderId}`}>Ver detalles del pedido <ArrowRight className="ml-2 h-4 w-4" /></Link>
            </Button>
          )}
          {variant !== "exito" && (
            <Button asChild size="lg" className="rounded-full">
              <Link to="/checkout">Reintentar</Link>
            </Button>
          )}
          <Button asChild variant="outline" size="lg" className="rounded-full">
            <Link to="/productos">Seguir comprando</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
