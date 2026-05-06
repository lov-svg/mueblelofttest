import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";
import { corsHeaders } from "https://esm.sh/@supabase/supabase-js@2.95.0/cors";
import { z } from "https://esm.sh/zod@3.23.8";

const ItemSchema = z.object({
  variant_id: z.string().uuid().nullable().optional(),
  product_id: z.string().uuid(),
  product_name: z.string().min(1).max(255),
  product_image: z.string().url().nullable().optional(),
  variant_label: z.string().max(255).nullable().optional(),
  quantity: z.number().int().positive(),
  unit_price: z.number().nonnegative(),
});

const BodySchema = z.object({
  // From the Card Brick onSubmit formData
  token: z.string().min(10),
  payment_method_id: z.string().min(1),
  issuer_id: z.string().optional().nullable(),
  installments: z.number().int().positive(),
  payer: z.object({
    email: z.string().email(),
    identification: z
      .object({ type: z.string().optional(), number: z.string().optional() })
      .optional()
      .nullable(),
  }),

  // Customer + shipping fields
  customer_email: z.string().email(),
  customer_phone: z.string().min(8).max(20),
  customer_name: z.string().min(2).max(100),
  shipping_address: z.string().min(5).max(200),
  shipping_city: z.string().min(2).max(80),
  shipping_state: z.string().min(2).max(80),
  shipping_zip: z.string().min(4).max(10),
  shipping_notes: z.string().max(300).optional(),
  shipping_cost: z.number().nonnegative(),
  items: z.array(ItemSchema).min(1),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const accessToken = Deno.env.get("MP_ACCESS_TOKEN");
    if (!accessToken) {
      return new Response(JSON.stringify({ error: "MP_ACCESS_TOKEN not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const parsed = BodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return new Response(JSON.stringify({ error: parsed.error.flatten() }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const data = parsed.data;

    const subtotal = data.items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
    const total = Number((subtotal + data.shipping_cost).toFixed(2));

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // 1. Create order (pending)
    const { data: order, error: orderErr } = await supabase
      .from("orders")
      .insert({
        customer_email: data.customer_email,
        customer_phone: data.customer_phone,
        customer_name: data.customer_name,
        shipping_address: data.shipping_address,
        shipping_city: data.shipping_city,
        shipping_state: data.shipping_state,
        shipping_zip: data.shipping_zip,
        shipping_notes: data.shipping_notes,
        subtotal,
        shipping_cost: data.shipping_cost,
        total,
        payment_method: "mercadopago",
        status: "pending",
      })
      .select()
      .single();
    if (orderErr || !order) throw orderErr ?? new Error("order create failed");

    const itemsRows = data.items.map((i) => ({
      order_id: order.id,
      variant_id: i.variant_id ?? null,
      product_id: i.product_id,
      product_name: i.product_name,
      product_image: i.product_image ?? null,
      variant_label: i.variant_label ?? null,
      quantity: i.quantity,
      unit_price: i.unit_price,
      line_total: i.unit_price * i.quantity,
    }));
    const { error: itemsErr } = await supabase.from("order_items").insert(itemsRows);
    if (itemsErr) throw itemsErr;

    // 2. Create payment via MP
    const projectId = Deno.env.get("SUPABASE_URL")!.match(/https:\/\/([^.]+)/)?.[1];
    const webhookUrl = `https://${projectId}.supabase.co/functions/v1/mp-webhook`;

    const paymentBody: Record<string, unknown> = {
      transaction_amount: total,
      token: data.token,
      description: `Pedido ${order.order_number}`,
      installments: data.installments,
      payment_method_id: data.payment_method_id,
      issuer_id: data.issuer_id ?? undefined,
      external_reference: order.id,
      notification_url: webhookUrl,
      statement_descriptor: "MUEBLELOFT",
      payer: {
        email: data.payer.email,
        first_name: data.customer_name.split(" ")[0],
        last_name: data.customer_name.split(" ").slice(1).join(" ") || data.customer_name,
        identification: data.payer.identification?.type
          ? { type: data.payer.identification.type, number: data.payer.identification.number }
          : undefined,
      },
    };

    const idempotencyKey = `${order.id}-${Date.now()}`;
    const mpRes = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(paymentBody),
    });

    const mpData = await mpRes.json();
    if (!mpRes.ok) {
      console.error("MP payment error:", mpData);
      await supabase.from("orders").update({
        status: "cancelled",
        payment_status_detail: `mp_payment_failed: ${JSON.stringify(mpData).slice(0, 500)}`,
      }).eq("id", order.id);
      return new Response(JSON.stringify({
        error: mpData.message ?? "Pago rechazado",
        cause: mpData.cause ?? null,
      }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // 3. Map MP status → our order status
    let orderStatus = "pending";
    if (mpData.status === "approved") orderStatus = "paid";
    else if (mpData.status === "rejected") orderStatus = "cancelled";
    else if (mpData.status === "in_process" || mpData.status === "pending") orderStatus = "pending";

    await supabase.from("orders").update({
      status: orderStatus,
      payment_provider_id: String(mpData.id),
      payment_status_detail: `${mpData.status}: ${mpData.status_detail ?? ""}`,
      payment_provider_meta: {
        payment_id: mpData.id,
        status: mpData.status,
        status_detail: mpData.status_detail,
        installments: mpData.installments,
        payment_method_id: mpData.payment_method_id,
      },
    }).eq("id", order.id);

    return new Response(JSON.stringify({
      order_id: order.id,
      order_number: order.order_number,
      status: mpData.status,
      status_detail: mpData.status_detail,
      payment_id: mpData.id,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
