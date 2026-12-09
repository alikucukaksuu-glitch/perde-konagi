alter table public.shop_iyzico_direct_pilot_sessions
  add column checkout_mode text not null default 'pilot' check (checkout_mode in ('pilot','storefront')),
  add column base_cents integer not null default 2000 check (base_cents > 0),
  add column paid_cents integer not null default 2000 check (paid_cents > 0),
  add column installment_count integer not null default 1 check (installment_count in (1,2,3,6,9,12)),
  add constraint shop_iyzico_direct_approved_quote check (
    (checkout_mode <> 'pilot' or (base_cents=2000 and paid_cents=2000 and installment_count=1))
    and ((installment_count <= 3 and base_cents=paid_cents) or (installment_count > 3 and base_cents<paid_cents))
  );
