create table public.shop_iyzico_checkout_sessions (
  transaction_id uuid primary key references public.shop_payment_transactions(id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.shop_iyzico_checkout_sessions enable row level security;
revoke all on public.shop_iyzico_checkout_sessions from public, anon, authenticated;
grant select, insert on public.shop_iyzico_checkout_sessions to service_role;
