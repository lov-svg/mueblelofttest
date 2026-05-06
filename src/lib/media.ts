import { supabase } from "@/integrations/supabase/client";

export type MediaAsset = {
  id: string;
  r2_key: string;
  url: string;
  filename: string;
  original_filename: string | null;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  alt_text: string | null;
  created_at: string;
};

export type MediaReference = {
  id: string;
  media_id: string;
  entity_type: "product_image" | "product_og" | "variant_image" | "option_value_swatch";
  entity_id: string;
};

export async function uploadMediaAsset(file: File): Promise<MediaAsset> {
  const fd = new FormData();
  fd.append("file", file, file.name);
  const { data, error } = await supabase.functions.invoke("media-upload", { body: fd });
  if (error) throw new Error(error.message);
  if (!data?.asset) throw new Error("Upload failed");
  return data.asset as MediaAsset;
}

export async function deleteMediaAssets(ids: string[], force = false): Promise<
  { ok: true } | { ok: false; references: MediaReference[] }
> {
  const { data, error } = await supabase.functions.invoke("media-delete", {
    body: { ids, force },
  });
  if (error) {
    // 409 → has_references
    const ctx = (error as any).context;
    if (ctx) {
      try {
        const json = await ctx.json?.();
        if (json?.error === "has_references") {
          return { ok: false, references: json.references ?? [] };
        }
      } catch { /* ignore */ }
    }
    throw new Error(error.message);
  }
  if (data?.error === "has_references") {
    return { ok: false, references: data.references ?? [] };
  }
  return { ok: true };
}

export async function listMediaAssets(): Promise<MediaAsset[]> {
  const { data, error } = await supabase
    .from("media_assets")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as MediaAsset[];
}

export async function countReferences(mediaIds: string[]): Promise<Record<string, number>> {
  if (mediaIds.length === 0) return {};
  const { data, error } = await supabase
    .from("media_references")
    .select("media_id")
    .in("media_id", mediaIds);
  if (error) return {};
  const map: Record<string, number> = {};
  for (const r of data ?? []) map[(r as any).media_id] = (map[(r as any).media_id] ?? 0) + 1;
  return map;
}

export function formatBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}
