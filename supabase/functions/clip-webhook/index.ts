import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";
import { corsHeaders } from "https://esm.sh/@supabase/supabase-js@2.95.0/cors";

// Clip webhook payload (varies by integration version):
// { id, status, amount, metadata: { order_id }, ... }
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    console.log("Clip webhook received", body);

    const orderId: string | undefined =
      body.metadata?.order_id ?? body.metadata?.order ?? body.external_reference;
    const providerId: string | undefined = body.id ?? body.payment_id ?? body.payment_request_id;
    const clipStatus: string | undefined = (body.status ?? body.payment_status)?.toString().toLowerCase();

    if (!orderId && !providerId) {
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    let newStatus: string | null = null;
    if (clipStatus) {
      if (["approved", "paid", "completed", "success", "succeeded"].includes(clipStatus)) newStatus = "paid";
      else if (["declined", "rejected", "failed", "cancelled", "canceled"].includes(clipStatus)) newStatus = "cancelled";
      else if (["refunded"].includes(clipStatus)) newStatus = "refunded";
    }

    const update: Record<string, unknown> = {
      payment_status_detail: clipStatus ?? null,
      payment_provider_meta: body,
    };
    if (providerId) update.payment_provider_id = String(providerId);
    if (newStatus) update.status = newStatus;

    let query = supabase.from("orders").update(update);
    if (orderId) query = query.eq("id", orderId);
    else query = query.eq("payment_provider_id", String(providerId));
    const { error } = await query;
    if (error) console.error("DB update error", error);

    return new Response("ok", { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error(err);
    return new Response("ok", { status: 200, headers: corsHeaders });
  }
});
