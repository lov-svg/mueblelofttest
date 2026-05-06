import { corsHeaders } from "https://esm.sh/@supabase/supabase-js@2.95.0/cors";

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const publicKey = Deno.env.get("MP_PUBLIC_KEY") ?? "";
  return new Response(JSON.stringify({ public_key: publicKey }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
