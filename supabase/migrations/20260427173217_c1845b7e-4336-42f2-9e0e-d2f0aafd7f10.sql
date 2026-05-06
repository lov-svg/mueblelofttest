-- When an option value is deleted, remove any product variant that uses it
CREATE OR REPLACE FUNCTION public.cleanup_orphan_variants_on_value_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.product_variants
  WHERE id IN (
    SELECT variant_id FROM public.product_variant_values
    WHERE option_value_id = OLD.id
  );
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_orphan_variants_on_value_delete ON public.option_values;
CREATE TRIGGER trg_cleanup_orphan_variants_on_value_delete
BEFORE DELETE ON public.option_values
FOR EACH ROW
EXECUTE FUNCTION public.cleanup_orphan_variants_on_value_delete();

-- When an option type is deleted, also remove any variants that referenced it
CREATE OR REPLACE FUNCTION public.cleanup_orphan_variants_on_type_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.product_variants
  WHERE id IN (
    SELECT variant_id FROM public.product_variant_values
    WHERE option_type_id = OLD.id
  );
  DELETE FROM public.product_options WHERE option_type_id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_orphan_variants_on_type_delete ON public.option_types;
CREATE TRIGGER trg_cleanup_orphan_variants_on_type_delete
BEFORE DELETE ON public.option_types
FOR EACH ROW
EXECUTE FUNCTION public.cleanup_orphan_variants_on_type_delete();