import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Building2, CheckCircle2, Copy, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import { formatPrice } from "@/lib/format";
import { toast } from "sonner";

type Bank = {
  bank_name: string;
  account_holder: string;
  account_number: string;
  clabe: string | null;
  reference_instructions: string | null;
};

const ThankYou = () => {
  const { orderId } = useParams();
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [bank, setBank] = useState<Bank | null>(null);

  useEffect(() => {
    if (!orderId) return;
    (async () => {
      const [{ data: order }, { data: bankData }] = await Promise.all([
        supabase.from("orders").select("order_number, total").eq("id", orderId).maybeSingle(),
        supabase.from("bank_settings").select("*").eq("active", true).limit(1).maybeSingle(),
      ]);
      if (order) {
        setOrderNumber(order.order_number);
        setTotal(Number(order.total));
      }
      if (bankData) setBank(bankData as Bank);
    })();
  }, [orderId]);

  const copy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado`);
  };

  return (
    <>
      <SEO title="¡Gracias por tu compra!" noIndex />
      <section className="container-page py-20">
        <div className="mx-auto max-w-xl text-center">
          <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="mt-6 font-display text-4xl">¡Recibimos tu pedido!</h1>
          <p className="mt-3 text-muted-foreground">
            Te enviamos un correo con los detalles. Realizá la transferencia con los datos de abajo y nos pondremos en contacto en menos de 24 horas hábiles.
          </p>

          {orderNumber && (
            <div className="mx-auto mt-8 max-w-sm rounded-xl border bg-secondary/40 p-5 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Pedido</span><span className="font-mono font-semibold">{orderNumber}</span></div>
              {total !== null && <div className="mt-2 flex justify-between"><span className="text-muted-foreground">Total</span><span className="font-semibold">{formatPrice(total)}</span></div>}
            </div>
          )}

          {bank && (
            <div className="mt-8 rounded-xl border bg-card p-6 text-left">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Building2 className="h-4 w-4 text-primary" /> Datos para transferencia
              </p>
              <dl className="mt-4 grid gap-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Titular</dt>
                  <dd className="font-medium">{bank.account_holder}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Banco</dt>
                  <dd className="font-medium">{bank.bank_name}</dd>
                </div>
                {bank.clabe && (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">CLABE</dt>
                    <dd className="flex items-center gap-2 font-mono">
                      {bank.clabe}
                      <button onClick={() => copy(bank.clabe!, "CLABE")} className="text-muted-foreground hover:text-foreground">
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </dd>
                  </div>
                )}
                {orderNumber && (
                  <div className="flex items-center justify-between gap-3 border-t pt-3">
                    <dt className="text-muted-foreground">Referencia</dt>
                    <dd className="font-mono font-semibold">{orderNumber}</dd>
                  </div>
                )}
              </dl>
              {bank.reference_instructions && (
                <p className="mt-4 text-xs text-muted-foreground">{bank.reference_instructions}</p>
              )}
            </div>
          )}

          <div className="mt-6 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-5 text-left text-sm">
            <p className="flex items-center gap-2 font-medium text-primary">
              <Mail className="h-4 w-4" /> Próximos pasos
            </p>
            <ol className="ml-5 mt-2 list-decimal space-y-1 text-foreground/80">
              <li>Realizá la transferencia con los datos de arriba.</li>
              <li>Enviá tu comprobante a <a className="text-primary underline" href="mailto:hola@muebleloft.com">hola@muebleloft.com</a> indicando tu número de pedido.</li>
              <li>Confirmamos el pago y coordinamos la entrega.</li>
            </ol>
          </div>

          <Button asChild className="mt-8 rounded-full" size="lg">
            <Link to="/productos">Seguir comprando</Link>
          </Button>
        </div>
      </section>
    </>
  );
};

export default ThankYou;
