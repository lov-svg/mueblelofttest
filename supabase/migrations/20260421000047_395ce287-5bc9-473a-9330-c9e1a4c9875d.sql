-- Catálogo global de tipos de opción (Material, Color, Tamaño, etc.)
CREATE TABLE public.option_types (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  is_color BOOLEAN NOT NULL DEFAULT false,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.option_types ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Option types public read" ON public.option_types
  FOR SELECT USING (true);

CREATE POLICY "Admins manage option types" ON public.option_types
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_option_types_updated_at
  BEFORE UPDATE ON public.option_types
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Catálogo global de valores por tipo de opción (Arena, Olivo, etc.)
CREATE TABLE public.option_values (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  option_type_id UUID NOT NULL REFERENCES public.option_types(id) ON DELETE CASCADE,
  value TEXT NOT NULL,
  hex TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (option_type_id, value)
);

ALTER TABLE public.option_values ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Option values public read" ON public.option_values
  FOR SELECT USING (true);

CREATE POLICY "Admins manage option values" ON public.option_values
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_option_values_updated_at
  BEFORE UPDATE ON public.option_values
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Qué opciones usa cada producto y en qué orden
CREATE TABLE public.product_options (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  option_type_id UUID NOT NULL REFERENCES public.option_types(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, option_type_id)
);

CREATE INDEX idx_product_options_product ON public.product_options(product_id);

ALTER TABLE public.product_options ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Product options public read" ON public.product_options
  FOR SELECT USING (true);

CREATE POLICY "Admins manage product options" ON public.product_options
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Composición: qué valores forman cada variante
CREATE TABLE public.product_variant_values (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  option_type_id UUID NOT NULL REFERENCES public.option_types(id) ON DELETE CASCADE,
  option_value_id UUID NOT NULL REFERENCES public.option_values(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (variant_id, option_type_id)
);

CREATE INDEX idx_pvv_variant ON public.product_variant_values(variant_id);
CREATE INDEX idx_pvv_value ON public.product_variant_values(option_value_id);

ALTER TABLE public.product_variant_values ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Variant values public read" ON public.product_variant_values
  FOR SELECT USING (true);

CREATE POLICY "Admins manage variant values" ON public.product_variant_values
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Seed inicial de tipos de opción comunes
INSERT INTO public.option_types (name, slug, is_color, display_order) VALUES
  ('Material', 'material', false, 1),
  ('Color', 'color', true, 2),
  ('Tamaño', 'tamano', false, 3)
ON CONFLICT (slug) DO NOTHING;