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
  return_origin: z.string().url(),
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
    const total = subtotal + data.shipping_cost;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // 1. Create order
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

    // 2. Insert items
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

    // 3. Build MP preference
    const mpItems = data.items.map((i) => ({
      id: i.variant_id ?? i.product_id,
      title: i.variant_label ? `${i.product_name} (${i.variant_label})` : i.product_name,
      quantity: i.quantity,
      unit_price: Number(i.unit_price),
      currency_id: "MXN",
    }));
    if (data.shipping_cost > 0) {
      mpItems.push({
        id: "shipping",
        title: "Envío",
        quantity: 1,
        unit_price: Number(data.shipping_cost),
        currency_id: "MXN",
      });
    }

    const projectId = Deno.env.get("SUPABASE_URL")!.match(/https:\/\/([^.]+)/)?.[1];
    const webhookUrl = `https://${projectId}.supabase.co/functions/v1/mp-webhook`;

    const preferenceBody = {
      items: mpItems,
      external_reference: order.id,
      payer: {
        name: data.customer_name,
        email: data.customer_email,
        phone: { number: data.customer_phone },
      },
      back_urls: {
        success: `${data.return_origin}/pago/exito?order=${order.id}`,
        failure: `${data.return_origin}/pago/fallido?order=${order.id}`,
        pending: `${data.return_origin}/pago/pendiente?order=${order.id}`,
      },
      auto_return: "approved",
      notification_url: webhookUrl,
      statement_descriptor: "MUEBLELOFT",
    };

    const mpRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(preferenceBody),
    });

    const mpData = await mpRes.json();
    if (!mpRes.ok) {
      console.error("MP preference error:", mpData);
      // Mark order as failed so it doesn't sit silently
      await supabase.from("orders").update({
        payment_status_detail: `mp_preference_failed: ${JSON.stringify(mpData).slice(0, 500)}`,
      }).eq("id", order.id);
      throw new Error(`MP API error: ${mpData.message ?? mpRes.status}`);
    }

    await supabase.from("orders").update({
      payment_provider_id: mpData.id,
      payment_provider_meta: { init_point: mpData.init_point, preference_id: mpData.id },
    }).eq("id", order.id);

    return new Response(JSON.stringify({
      order_id: order.id,
      order_number: order.order_number,
      init_point: mpData.init_point,
      preference_id: mpData.id,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
