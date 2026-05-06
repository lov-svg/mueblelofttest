// Cloudflare R2 upload via S3-compatible API (SigV4) + media_assets registration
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
const R2_PUBLIC_BASE_URL = (Deno.env.get("R2_PUBLIC_BASE_URL") ?? "").replace(/\/+$/, "");

const PREFIX = "content/v1/";

const r2 = new AwsClient({
  accessKeyId: R2_ACCESS_KEY_ID,
  secretAccessKey: R2_SECRET_ACCESS_KEY,
  service: "s3",
  region: "auto",
});

function endpointFor(key: string) {
  return `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}/${encodeURI(key)}`;
}

async function r2Exists(key: string): Promise<boolean> {
  const res = await r2.fetch(endpointFor(key), { method: "HEAD" });
  return res.status === 200;
}

async function r2Put(key: string, body: ArrayBuffer, contentType: string) {
  const res = await r2.fetch(endpointFor(key), {
    method: "PUT",
    body,
    headers: { "Content-Type": contentType },
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`R2 PUT failed [${res.status}]: ${txt}`);
  }
}

function uniqueName(filename: string, suffix: number): string {
  if (suffix === 0) return filename;
  const dot = filename.lastIndexOf(".");
  if (dot <= 0) return `${filename}-${suffix}`;
  return `${filename.slice(0, dot)}-${suffix}${filename.slice(dot)}`;
}

async function getImageDimensions(bytes: Uint8Array, mime: string): Promise<{ w?: number; h?: number }> {
  try {
    if (mime === "image/png" && bytes.length >= 24) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return { w: dv.getUint32(16), h: dv.getUint32(20) };
    }
    if (mime === "image/jpeg") {
      let i = 2;
      while (i < bytes.length) {
        if (bytes[i] !== 0xff) break;
        const marker = bytes[i + 1];
        const size = (bytes[i + 2] << 8) | bytes[i + 3];
        if (marker >= 0xc0 && marker <= 0xc3) {
          const h = (bytes[i + 5] << 8) | bytes[i + 6];
          const w = (bytes[i + 7] << 8) | bytes[i + 8];
          return { w, h };
        }
        i += 2 + size;
      }
    }
  } catch { /* ignore */ }
  return {};
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Auth + admin check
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

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return new Response(JSON.stringify({ error: "Expected multipart/form-data" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return new Response(JSON.stringify({ error: "Missing 'file'" }), {
      status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const originalName = (file.name || "file").replace(/[\r\n\\/]/g, "_").slice(0, 255);
  const mime = file.type || "application/octet-stream";
  const buf = new Uint8Array(await file.arrayBuffer());

  // Extract extension from original filename (fallback to mime)
  const dot = originalName.lastIndexOf(".");
  let ext = dot > 0 ? originalName.slice(dot + 1).toLowerCase() : "";
  if (!ext) {
    const map: Record<string, string> = {
      "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
      "image/gif": "gif", "image/avif": "avif", "image/svg+xml": "svg",
    };
    ext = map[mime] ?? "bin";
  }

  // Instagram-style random name: 9 + 17 + 19 digits + _n
  const randDigits = (n: number) => {
    let s = "";
    const buf2 = new Uint8Array(n);
    crypto.getRandomValues(buf2);
    for (let i = 0; i < n; i++) s += (buf2[i] % 10).toString();
    if (s[0] === "0") s = (1 + (buf2[0] % 9)).toString() + s.slice(1);
    return s;
  };
  const makeName = () => `${randDigits(9)}_${randDigits(17)}_${randDigits(19)}_n.${ext}`;

  let candidate = makeName();
  let tries = 0;
  while (await r2Exists(`${PREFIX}${candidate}`)) {
    tries += 1;
    candidate = makeName();
    if (tries > 5) break;
  }
  const r2Key = `${PREFIX}${candidate}`;


  await r2Put(r2Key, buf.buffer, mime);

  const dims = await getImageDimensions(buf, mime);
  const url = `${R2_PUBLIC_BASE_URL}/${r2Key}`;

  const { data: inserted, error: insErr } = await admin
    .from("media_assets")
    .insert({
      r2_key: r2Key,
      url,
      filename: candidate,
      original_filename: originalName,
      mime_type: mime,
      size_bytes: buf.byteLength,
      width: dims.w ?? null,
      height: dims.h ?? null,
      created_by: userId,
    })
    .select()
    .single();

  if (insErr) {
    return new Response(JSON.stringify({ error: insErr.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ asset: inserted }), {
    status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
