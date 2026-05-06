ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sale_price numeric,
  ADD COLUMN IF NOT EXISTS sale_starts_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS sale_ends_at timestamp with time zone;