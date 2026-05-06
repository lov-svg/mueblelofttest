-- Agregar nuevos valores al enum payment_method
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'mercadopago';
ALTER TYPE payment_method ADD VALUE IF NOT EXISTS 'clip';

-- Agregar columnas nuevas a orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_provider_id text,
  ADD COLUMN IF NOT EXISTS payment_status_detail text,
  ADD COLUMN IF NOT EXISTS payment_provider_meta jsonb;

-- Índice para reconciliar webhooks rápido
CREATE INDEX IF NOT EXISTS idx_orders_payment_provider_id ON public.orders(payment_provider_id);