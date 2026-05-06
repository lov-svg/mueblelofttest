-- ============ media_assets ============
CREATE TABLE public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  r2_key text NOT NULL UNIQUE,
  url text NOT NULL UNIQUE,
  filename text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/octet-stream',
  size_bytes bigint NOT NULL DEFAULT 0,
  width integer,
  height integer,
  alt_text text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_media_assets_filename ON public.media_assets (filename);
CREATE INDEX idx_media_assets_created_at ON public.media_assets (created_at DESC);

ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Media assets public read"
  ON public.media_assets FOR SELECT
  USING (true);

CREATE POLICY "Admins manage media assets"
  ON public.media_assets FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_media_assets_updated_at
  BEFORE UPDATE ON public.media_assets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ media_references ============
CREATE TABLE public.media_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  media_id uuid NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('product_image','product_og','variant_image','option_value_swatch')),
  entity_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (media_id, entity_type, entity_id)
);

CREATE INDEX idx_media_refs_media ON public.media_references (media_id);
CREATE INDEX idx_media_refs_entity ON public.media_references (entity_type, entity_id);

ALTER TABLE public.media_references ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Media refs public read"
  ON public.media_references FOR SELECT USING (true);

CREATE POLICY "Admins manage media refs"
  ON public.media_references FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- ============ Helpers ============
-- Resolves a URL back to a media_assets.id (NULL if not in library; e.g. legacy Supabase Storage URLs)
CREATE OR REPLACE FUNCTION public.media_id_for_url(_url text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.media_assets WHERE url = _url LIMIT 1;
$$;

-- ============ Sync triggers ============

-- products.images (text[]) and products.og_image
CREATE OR REPLACE FUNCTION public.sync_product_media_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_urls text[];
  new_urls text[];
  url text;
  mid uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.media_references
      WHERE entity_id = OLD.id AND entity_type IN ('product_image','product_og');
    RETURN OLD;
  END IF;

  -- product_image refs
  old_urls := COALESCE(CASE WHEN TG_OP='UPDATE' THEN OLD.images END, '{}');
  new_urls := COALESCE(NEW.images, '{}');

  -- Remove refs no longer present
  FOREACH url IN ARRAY old_urls LOOP
    IF NOT (url = ANY(new_urls)) THEN
      mid := public.media_id_for_url(url);
      IF mid IS NOT NULL THEN
        DELETE FROM public.media_references
          WHERE media_id = mid AND entity_type='product_image' AND entity_id = NEW.id;
      END IF;
    END IF;
  END LOOP;

  -- Add new refs
  FOREACH url IN ARRAY new_urls LOOP
    IF TG_OP='INSERT' OR NOT (url = ANY(old_urls)) THEN
      mid := public.media_id_for_url(url);
      IF mid IS NOT NULL THEN
        INSERT INTO public.media_references (media_id, entity_type, entity_id)
          VALUES (mid, 'product_image', NEW.id)
          ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END LOOP;

  -- og_image
  IF TG_OP='UPDATE' AND OLD.og_image IS DISTINCT FROM NEW.og_image THEN
    IF OLD.og_image IS NOT NULL THEN
      mid := public.media_id_for_url(OLD.og_image);
      IF mid IS NOT NULL THEN
        DELETE FROM public.media_references
          WHERE media_id = mid AND entity_type='product_og' AND entity_id = NEW.id;
      END IF;
    END IF;
  END IF;
  IF NEW.og_image IS NOT NULL AND (TG_OP='INSERT' OR OLD.og_image IS DISTINCT FROM NEW.og_image) THEN
    mid := public.media_id_for_url(NEW.og_image);
    IF mid IS NOT NULL THEN
      INSERT INTO public.media_references (media_id, entity_type, entity_id)
        VALUES (mid, 'product_og', NEW.id)
        ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_product_media
  AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.sync_product_media_refs();

-- product_variants.image_url
CREATE OR REPLACE FUNCTION public.sync_variant_media_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mid uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.media_references
      WHERE entity_id = OLD.id AND entity_type = 'variant_image';
    RETURN OLD;
  END IF;

  IF TG_OP='UPDATE' AND OLD.image_url IS DISTINCT FROM NEW.image_url THEN
    IF OLD.image_url IS NOT NULL THEN
      mid := public.media_id_for_url(OLD.image_url);
      IF mid IS NOT NULL THEN
        DELETE FROM public.media_references
          WHERE media_id = mid AND entity_type='variant_image' AND entity_id = NEW.id;
      END IF;
    END IF;
  END IF;

  IF NEW.image_url IS NOT NULL AND (TG_OP='INSERT' OR OLD.image_url IS DISTINCT FROM NEW.image_url) THEN
    mid := public.media_id_for_url(NEW.image_url);
    IF mid IS NOT NULL THEN
      INSERT INTO public.media_references (media_id, entity_type, entity_id)
        VALUES (mid, 'variant_image', NEW.id)
        ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_variant_media
  AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.sync_variant_media_refs();

-- option_values.image_url
CREATE OR REPLACE FUNCTION public.sync_option_value_media_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mid uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.media_references
      WHERE entity_id = OLD.id AND entity_type = 'option_value_swatch';
    RETURN OLD;
  END IF;

  IF TG_OP='UPDATE' AND OLD.image_url IS DISTINCT FROM NEW.image_url THEN
    IF OLD.image_url IS NOT NULL THEN
      mid := public.media_id_for_url(OLD.image_url);
      IF mid IS NOT NULL THEN
        DELETE FROM public.media_references
          WHERE media_id = mid AND entity_type='option_value_swatch' AND entity_id = NEW.id;
      END IF;
    END IF;
  END IF;

  IF NEW.image_url IS NOT NULL AND (TG_OP='INSERT' OR OLD.image_url IS DISTINCT FROM NEW.image_url) THEN
    mid := public.media_id_for_url(NEW.image_url);
    IF mid IS NOT NULL THEN
      INSERT INTO public.media_references (media_id, entity_type, entity_id)
        VALUES (mid, 'option_value_swatch', NEW.id)
        ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_option_value_media
  AFTER INSERT OR UPDATE OR DELETE ON public.option_values
  FOR EACH ROW EXECUTE FUNCTION public.sync_option_value_media_refs();