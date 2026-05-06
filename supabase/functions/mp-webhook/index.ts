import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";
import { corsHeaders } from "https://esm.sh/@supabase/supabase-js@2.95.0/cors";

// MP sends notifications as POST with either query params (?topic=payment&id=...)
// or JSON body { type: "payment", data: { id: "..." } }.
// Webhook secret validation (optional; only if MP_WEBHOOK_SECRET set + signature header present).

async function verifySignature(req: Request, dataId: string, requestId: string | null): Promise<boolean> {
  const secret = Deno.env.get("MP_WEBHOOK_SECRET");
  if (!secret) return true; // not configured yet — accept (dev)
  const sigHeader = req.headers.get("x-signature");
  if (!sigHeader) return false;

  // x-signature: "ts=1234567,v1=abcdef..."
  const parts = Object.fromEntries(sigHeader.split(",").map((p) => p.trim().split("=")));
  const ts = parts["ts"];
  const v1 = parts["v1"];
  if (!ts || !v1) return false;

  const manifest = `id:${dataId};request-id:${requestId ?? ""};ts:${ts};`;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  const hex = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === v1;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const accessToken = Deno.env.get("MP_ACCESS_TOKEN")!;
    const url = new URL(req.url);

    let topic = url.searchParams.get("topic") ?? url.searchParams.get("type");
    let dataId = url.searchParams.get("id") ?? url.searchParams.get("data.id");

    if (req.method === "POST") {
      try {
        const body = await req.json();
        topic = topic ?? body.type ?? body.topic;
        dataId = dataId ?? body.data?.id ?? body.resource;
      } catch { /* empty body ok */ }
    }

    console.log("MP webhook received", { topic, dataId });

    if (!topic || !dataId) {
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    // Only handle payment notifications
    if (!String(topic).includes("payment")) {
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    const requestId = req.headers.get("x-request-id");
    const valid = await verifySignature(req, String(dataId), requestId);
    if (!valid) {
      console.warn("Invalid MP signature");
      return new Response("invalid signature", { status: 401, headers: corsHeaders });
    }

    // Fetch payment
    const payRes = await fetch(`https://api.mercadopago.com/v1/payments/${dataId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!payRes.ok) {
      console.error("MP fetch payment failed", await payRes.text());
      return new Response("ok", { status: 200, headers: corsHeaders });
    }
    const pay = await payRes.json();
    const orderId: string | undefined = pay.external_reference;
    if (!orderId) return new Response("ok", { status: 200, headers: corsHeaders });

    // Map MP status → order status
    const mpStatus: string = pay.status; // approved, pending, in_process, rejected, refunded, cancelled
    let newStatus: string | null = null;
    if (mpStatus === "approved") newStatus = "paid";
    else if (mpStatus === "rejected" || mpStatus === "cancelled") newStatus = "cancelled";
    else if (mpStatus === "refunded") newStatus = "refunded";
    // pending / in_process → leave as 'pending'

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const update: Record<string, unknown> = {
      payment_status_detail: mpStatus,
      payment_provider_id: String(pay.id),
      payment_provider_meta: {
        payment_id: pay.id,
        status: pay.status,
        status_detail: pay.status_detail,
        payment_type: pay.payment_type_id,
        payment_method: pay.payment_method_id,
        transaction_amount: pay.transaction_amount,
      },
    };
    if (newStatus) update.status = newStatus;

    const { error } = await supabase.from("orders").update(update).eq("id", orderId);
    if (error) console.error("DB update error", error);

    return new Response("ok", { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error(err);
    return new Response("ok", { status: 200, headers: corsHeaders });
  }
});
