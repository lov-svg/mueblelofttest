// Delete media asset(s) from R2 and DB. Optionally cascade-clean references.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { AwsClient } from "https://esm.sh/aws4fetch@1.0.20";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const R2_ACCOUNT_ID = Deno.env.get("R2_ACCOUNT_ID")!;
const R2_ACCESS_KEY_ID = Deno.env.get("R2_ACCESS_KEY_ID")!;
const R2_SECRET_ACCESS_KEY = Deno.env.get("R2_SECRET_ACCESS_KEY")!;
const R2_BUCKET = Deno.env.get("R2_BUCKET")!;

const r2 = new AwsClient({
  accessKeyId: R2_ACCESS_KEY_ID,
  secretAccessKey: R2_SECRET_ACCESS_KEY,
  service: "s3",
  region: "auto",
});

function endpointFor(key: string) {
  return `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}/${encodeURI(key)}`;
}

async function r2Delete(key: string) {
  const res = await r2.fetch(endpointFor(key), { method: "DELETE" });
  if (!res.ok && res.status !== 404) {
    const txt = await res.text();
    throw new Error(`R2 DELETE failed [${res.status}]: ${txt}`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: userData, error: userErr } = await userClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const userId = userData.user.id;
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
  const { data: roles } = await admin
    .from("user_roles").select("role").eq("user_id", userId).eq("role", "admin");
  if (!roles || roles.length === 0) {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const body = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body?.ids) ? body.ids : (body?.id ? [body.id] : []);
  const force: boolean = !!body?.force;

  if (ids.length === 0) {
    return new Response(JSON.stringify({ error: "Missing ids" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Load assets
  const { data: assets, error: aErr } = await admin
    .from("media_assets").select("*").in("id", ids);
  if (aErr || !assets) {
    return new Response(JSON.stringify({ error: aErr?.message ?? "Not found" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Check references
  const { data: refs } = await admin
    .from("media_references").select("*").in("media_id", ids);

  if ((refs?.length ?? 0) > 0 && !force) {
    return new Response(JSON.stringify({
      error: "has_references",
      references: refs,
    }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // If forcing, clean references in entity tables
  if (force && refs && refs.length > 0) {
    for (const r of refs) {
      const url = assets.find((a) => a.id === r.media_id)?.url;
      if (!url) continue;
      try {
        if (r.entity_type === "product_image") {
          const { data: prod } = await admin
            .from("products").select("id, images").eq("id", r.entity_id).maybeSingle();
          if (prod?.images) {
            const next = (prod.images as string[]).filter((u) => u !== url);
            await admin.from("products").update({ images: next }).eq("id", r.entity_id);
          }
        } else if (r.entity_type === "product_og") {
          await admin.from("products").update({ og_image: null }).eq("id", r.entity_id);
        } else if (r.entity_type === "variant_image") {
          await admin.from("product_variants").update({ image_url: null }).eq("id", r.entity_id);
        } else if (r.entity_type === "option_value_swatch") {
          await admin.from("option_values").update({ image_url: null }).eq("id", r.entity_id);
        }
      } catch (e) {
        console.error("Failed to clean reference", r, e);
      }
    }
  }

  // Delete from R2
  for (const a of assets) {
    try { await r2Delete(a.r2_key); } catch (e) { console.error("R2 delete failed", a.r2_key, e); }
  }

  // Delete DB rows (cascades media_references)
  const { error: dErr } = await admin.from("media_assets").delete().in("id", ids);
  if (dErr) {
    return new Response(JSON.stringify({ error: dErr.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ ok: true, deleted: assets.length }), {
    status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
