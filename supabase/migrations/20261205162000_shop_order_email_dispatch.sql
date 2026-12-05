alter table public.shop_checkout_document_delivery_queue
  add column first_attempt_at timestamptz,
  add column provider_message_id text;
