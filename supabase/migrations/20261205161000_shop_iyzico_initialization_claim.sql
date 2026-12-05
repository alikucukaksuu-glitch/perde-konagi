alter table public.shop_iyzico_checkout_sessions
  alter column token_hash drop not null,
  add column payment_page_url text,
  add constraint shop_iyzico_checkout_session_complete
    check (token_hash is not null or payment_page_url is null);
grant update on public.shop_iyzico_checkout_sessions to service_role;
