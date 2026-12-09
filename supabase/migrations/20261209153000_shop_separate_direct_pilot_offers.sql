alter table public.shop_owner_pickup_offers
  add column direct_pilot boolean not null default false,
  drop constraint shop_owner_pickup_offers_owner_id_key;
create unique index shop_owner_pickup_offers_one_active_per_owner
  on public.shop_owner_pickup_offers(owner_id) where enabled;
