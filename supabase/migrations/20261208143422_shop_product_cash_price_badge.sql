alter table public.shop_products
  add column show_cash_price_installment_badge boolean not null default false;

grant update (show_cash_price_installment_badge) on public.shop_products to authenticated;
