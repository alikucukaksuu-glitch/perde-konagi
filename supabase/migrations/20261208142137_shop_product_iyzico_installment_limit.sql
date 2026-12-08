alter table public.shop_products
  add column iyzico_installment_limit smallint
  constraint shop_products_iyzico_installment_limit_check
  check (iyzico_installment_limit in (1, 2, 3, 6, 9, 12));

grant update (iyzico_installment_limit) on public.shop_products to authenticated;
