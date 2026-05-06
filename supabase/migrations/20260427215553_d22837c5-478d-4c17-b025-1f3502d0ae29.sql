ALTER TABLE public.products
ADD COLUMN free_shipping boolean NOT NULL DEFAULT false,
ADD COLUMN shipping_cost numeric NOT NULL DEFAULT 0;