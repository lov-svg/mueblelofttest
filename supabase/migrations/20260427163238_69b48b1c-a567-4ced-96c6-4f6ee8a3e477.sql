-- Add display_type to option_types: 'text' | 'color' | 'image'
ALTER TABLE public.option_types
  ADD COLUMN IF NOT EXISTS display_type text NOT NULL DEFAULT 'text';

-- Backfill from existing is_color flag
UPDATE public.option_types
  SET display_type = CASE WHEN is_color THEN 'color' ELSE 'text' END
  WHERE display_type = 'text';

-- Constrain allowed values
ALTER TABLE public.option_types
  DROP CONSTRAINT IF EXISTS option_types_display_type_check;
ALTER TABLE public.option_types
  ADD CONSTRAINT option_types_display_type_check
  CHECK (display_type IN ('text', 'color', 'image'));

-- Add image_url to option_values for image swatches
ALTER TABLE public.option_values
  ADD COLUMN IF NOT EXISTS image_url text;

-- Storage bucket for option swatch images (public read)
INSERT INTO storage.buckets (id, name, public)
  VALUES ('option-swatches', 'option-swatches', true)
  ON CONFLICT (id) DO NOTHING;

-- Public read access
DROP POLICY IF EXISTS "Option swatches are publicly readable" ON storage.objects;
CREATE POLICY "Option swatches are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'option-swatches');

-- Admins can upload
DROP POLICY IF EXISTS "Admins upload option swatches" ON storage.objects;
CREATE POLICY "Admins upload option swatches"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'option-swatches' AND has_role(auth.uid(), 'admin'::app_role));

-- Admins can update
DROP POLICY IF EXISTS "Admins update option swatches" ON storage.objects;
CREATE POLICY "Admins update option swatches"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'option-swatches' AND has_role(auth.uid(), 'admin'::app_role));

-- Admins can delete
DROP POLICY IF EXISTS "Admins delete option swatches" ON storage.objects;
CREATE POLICY "Admins delete option swatches"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'option-swatches' AND has_role(auth.uid(), 'admin'::app_role));