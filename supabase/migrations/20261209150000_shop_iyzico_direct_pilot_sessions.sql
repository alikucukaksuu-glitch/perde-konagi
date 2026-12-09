create table public.shop_iyzico_direct_pilot_sessions (
  transaction_id uuid primary key references public.shop_payment_transactions(id) on delete restrict,
  provider_payment_id text unique check (provider_payment_id ~ '^[0-9]{1,20}$'),
  state text not null default 'initializing' check (state in ('initializing','awaiting','authorizing','paid')),
  created_at timestamptz not null default now()
);
alter table public.shop_iyzico_direct_pilot_sessions enable row level security;
revoke all on public.shop_iyzico_direct_pilot_sessions from public, anon, authenticated;
grant select, insert, update on public.shop_iyzico_direct_pilot_sessions to service_role;
