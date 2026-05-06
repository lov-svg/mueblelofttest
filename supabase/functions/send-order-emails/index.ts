// Sends two emails when a new order is created:
//  1. Confirmation to the customer (with bank details if transfer)
//  2. Notification to the admin
import "https://deno.land/x/xhr@0.1.0/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const ADMIN_EMAIL = Deno.env.get("ADMIN_NOTIFICATION_EMAIL") ?? "fernando@corvimultimedia.com";
const FROM_EMAIL = "Mueble Loft <pedidos@auth.muebleloft.com>";
const REPLY_TO = "hola@muebleloft.com";
const SITE_URL = "https://loft-style-shop.lovable.app";
const BRAND = "#748139";

interface Body {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingState: string;
  shippingZip: string;
  paymentMethod: "transfer" | "mercadopago" | "clip";
  subtotal: number;
  shipping: number;
  total: number;
  item: {
    name: string;
    image: string;
    variantLabel: string;
    quantity: number;
    unitPrice: number;
  };
  bank?: {
    bank_name: string;
    account_holder: string;
    account_number: string;
    clabe?: string | null;
    reference_instructions?: string | null;
  } | null;
}

const fmt = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const customerHtml = (b: Body) => `<!doctype html>
<html><body style="margin:0;padding:0;background:#f6f5f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1a1a1a;">
<div style="max-width:600px;margin:0 auto;background:#fff;">
  <div style="background:${BRAND};padding:24px;text-align:center;">
    <h1 style="color:#fff;margin:0;font-size:22px;letter-spacing:0.5px;">MUEBLE LOFT</h1>
  </div>
  <div style="padding:32px 28px;">
    <h2 style="margin:0 0 8px;font-size:20px;">¡Gracias por tu compra, ${escape(b.customerName)}!</h2>
    <p style="margin:0 0 20px;color:#555;font-size:14px;">Recibimos tu pedido <strong>${b.orderNumber}</strong>. Te confirmaremos en breve.</p>

    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #eee;border-radius:8px;overflow:hidden;margin-bottom:20px;">
      <tr>
        <td style="padding:14px;width:80px;"><img src="${escape(b.item.image)}" alt="" width="64" height="64" style="border-radius:6px;object-fit:cover;display:block;"/></td>
        <td style="padding:14px;font-size:14px;">
          <strong>${escape(b.item.name)}</strong><br/>
          <span style="color:#777;">${escape(b.item.variantLabel)} · x${b.item.quantity}</span>
        </td>
        <td style="padding:14px;text-align:right;font-weight:600;font-size:14px;">${fmt(b.item.unitPrice * b.item.quantity)}</td>
      </tr>
    </table>

    <table width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin-bottom:24px;">
      <tr><td style="color:#777;padding:4px 0;">Subtotal</td><td style="text-align:right;padding:4px 0;">${fmt(b.subtotal)}</td></tr>
      <tr><td style="color:#777;padding:4px 0;">Envío</td><td style="text-align:right;padding:4px 0;">${b.shipping === 0 ? "Gratis" : fmt(b.shipping)}</td></tr>
      <tr><td style="padding:10px 0 0;border-top:1px solid #eee;font-weight:700;">Total</td><td style="padding:10px 0 0;border-top:1px solid #eee;text-align:right;font-weight:700;color:${BRAND};">${fmt(b.total)}</td></tr>
    </table>

    ${b.paymentMethod === "transfer" && b.bank ? `
    <div style="background:#f6f5f1;border-radius:8px;padding:18px;margin-bottom:20px;">
      <h3 style="margin:0 0 10px;font-size:15px;">Datos para transferencia</h3>
      <p style="margin:4px 0;font-size:13px;"><strong>Banco:</strong> ${escape(b.bank.bank_name)}</p>
      <p style="margin:4px 0;font-size:13px;"><strong>Titular:</strong> ${escape(b.bank.account_holder)}</p>
      <p style="margin:4px 0;font-size:13px;font-family:monospace;"><strong>Cuenta:</strong> ${escape(b.bank.account_number)}</p>
      ${b.bank.clabe ? `<p style="margin:4px 0;font-size:13px;font-family:monospace;"><strong>CLABE:</strong> ${escape(b.bank.clabe)}</p>` : ""}
      <p style="margin:10px 0 0;font-size:12px;color:#666;">Referencia: <strong>${b.orderNumber}</strong></p>
    </div>` : ""}

    <h3 style="font-size:15px;margin:20px 0 8px;">Envío a</h3>
    <p style="margin:0;font-size:13px;color:#555;line-height:1.5;">
      ${escape(b.customerName)}<br/>
      ${escape(b.shippingAddress)}<br/>
      ${escape(b.shippingCity)}, ${escape(b.shippingState)} ${escape(b.shippingZip)}<br/>
      Tel: ${escape(b.customerPhone)}
    </p>

    <p style="margin:30px 0 0;font-size:12px;color:#888;text-align:center;">
      ¿Dudas? Respondé este email.<br/>
      <a href="${SITE_URL}" style="color:${BRAND};text-decoration:none;">muebleloft.com</a>
    </p>
  </div>
</div></body></html>`;

const adminHtml = (b: Body) => `<!doctype html>
<html><body style="margin:0;padding:0;background:#f6f5f1;font-family:-apple-system,sans-serif;color:#1a1a1a;">
<div style="max-width:600px;margin:0 auto;background:#fff;padding:28px;">
  <h2 style="margin:0 0 6px;color:${BRAND};">🛒 Nuevo pedido</h2>
  <p style="margin:0 0 18px;color:#555;font-size:14px;">Pedido <strong>${b.orderNumber}</strong> · ${fmt(b.total)} · ${b.paymentMethod.toUpperCase()}</p>

  <table width="100%" style="font-size:13px;border-collapse:collapse;">
    <tr><td style="padding:6px 0;color:#777;">Cliente</td><td style="padding:6px 0;">${escape(b.customerName)}</td></tr>
    <tr><td style="padding:6px 0;color:#777;">Email</td><td style="padding:6px 0;">${escape(b.customerEmail)}</td></tr>
    <tr><td style="padding:6px 0;color:#777;">Teléfono</td><td style="padding:6px 0;">${escape(b.customerPhone)}</td></tr>
    <tr><td style="padding:6px 0;color:#777;vertical-align:top;">Dirección</td><td style="padding:6px 0;">${escape(b.shippingAddress)}, ${escape(b.shippingCity)}, ${escape(b.shippingState)} ${escape(b.shippingZip)}</td></tr>
    <tr><td style="padding:6px 0;color:#777;">Producto</td><td style="padding:6px 0;">${escape(b.item.name)} (${escape(b.item.variantLabel)}) x${b.item.quantity}</td></tr>
  </table>

  <p style="margin:24px 0 0;"><a href="${SITE_URL}/admin" style="background:${BRAND};color:#fff;text-decoration:none;padding:10px 20px;border-radius:6px;font-size:14px;display:inline-block;">Ver en panel admin</a></p>
</div></body></html>`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY no configurado");
    const body = (await req.json()) as Body;

    const send = (to: string, subject: string, html: string) =>
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${RESEND_API_KEY}` },
        body: JSON.stringify({ from: FROM_EMAIL, to: [to], reply_to: REPLY_TO, subject, html }),
      });

    const [custRes, admRes] = await Promise.all([
      send(body.customerEmail, `Confirmación de pedido ${body.orderNumber} · Mueble Loft`, customerHtml(body)),
      send(ADMIN_EMAIL, `🛒 Nuevo pedido ${body.orderNumber} · ${fmt(body.total)}`, adminHtml(body)),
    ]);

    const customer = await custRes.json();
    const admin = await admRes.json();
    console.log("Resend customer:", custRes.status, customer);
    console.log("Resend admin:", admRes.status, admin);

    return new Response(JSON.stringify({ ok: true, customer, admin }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("send-order-emails error:", err);
    return new Response(JSON.stringify({ ok: false, error: (err as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
