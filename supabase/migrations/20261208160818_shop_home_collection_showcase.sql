create schema if not exists shop_home_private;
revoke all on schema shop_home_private from public;
grant usage on schema shop_home_private to anon, authenticated;

create table public.shop_home_layouts (
  stage text primary key check (stage in ('draft','live')),
  design text not null check (design in ('legacy','collections')),
  sections jsonb not null check (jsonb_typeof(sections)='array' and jsonb_array_length(sections)<=60),
  revision uuid not null default gen_random_uuid()
);
alter table public.shop_home_layouts enable row level security;
revoke all on public.shop_home_layouts from public,anon,authenticated;
grant select on public.shop_home_layouts to anon,authenticated;
grant update(design,sections,revision) on public.shop_home_layouts to authenticated;
create policy home_read_live on public.shop_home_layouts for select to anon,authenticated using(stage='live');
create policy home_editor_read on public.shop_home_layouts for select to authenticated using(
  exists(select 1 from public.admin_access a where a.user_id=(select auth.uid()) and a.role in ('admin','owner'))
);
create policy home_editor_write on public.shop_home_layouts for update to authenticated using(
  exists(select 1 from public.admin_access a where a.user_id=(select auth.uid()) and a.role in ('admin','owner'))
) with check (
  exists(select 1 from public.admin_access a where a.user_id=(select auth.uid()) and a.role in ('admin','owner'))
);
insert into public.shop_home_layouts(stage,design,sections)
select stage,'legacy', '[{"id":"offers","kind":"offers","title":"{ay} Ayına Özel Fırsatlar","description":"","visible":true,"count":15,"sort":"auto","products":[],"countdown":true,"start":"","end":""},{"id":"best","kind":"best","title":"Çok Satanlar","description":"Bu ay en çok tercih edilen perde modelleri.","visible":true,"count":15,"sort":"auto","products":[]},{"id":"zebra-plise","kind":"banners","title":"Koleksiyonları keşfet","description":"","visible":true,"count":15,"sort":"auto","products":[],"banners":[{"family":"zebra","title":"Zebra Perde Koleksiyonu","description":"Işığı ince şeritlerle ayarlayın.","href":"zebra-perde.html","image":""},{"family":"plise","title":"Plise Perde Koleksiyonu","description":"Camlarınıza yakından uyum sağlayan dokular.","href":"plise-perde.html","image":""}]},{"id":"zebra","kind":"zebra","title":"Zebra Perde Modelleri","description":"","visible":true,"count":15,"sort":"auto","products":[]},{"id":"plise","kind":"plise","title":"Plise Perde Modelleri","description":"","visible":true,"count":15,"sort":"auto","products":[]},{"id":"stor","kind":"stor","title":"Stor Perde Modelleri","description":"","visible":true,"count":15,"sort":"auto","products":[]},{"id":"tul-ahsap","kind":"banners","title":"Tül ve ahşap koleksiyonları","description":"","visible":true,"count":15,"sort":"auto","products":[],"banners":[{"family":"tul","title":"Tül Perde Koleksiyonu","description":"Gün ışığını yumuşatan hafif dokular.","href":"tul-perde.html","image":""},{"family":"wood","title":"Ahşap Jaluzi Perde Koleksiyonu","description":"Doğal ahşapla ışığın yönünü belirleyin.","href":"ahsap-jaluzi.html","image":""}]},{"id":"blackout","kind":"blackout","title":"Blackout Karartma Perdeler","description":"","visible":true,"count":15,"sort":"auto","products":[]},{"id":"double","kind":"double","title":"Çift Mekanizmalı Perde Modelleri","description":"","visible":true,"count":15,"sort":"auto","products":[]},{"id":"tul","kind":"tul","title":"Tül Perde Modelleri","description":"","visible":true,"count":15,"sort":"auto","products":[]},{"id":"wood","kind":"wood","title":"Ahşap Jaluzi Perde Modelleri","description":"","visible":true,"count":15,"sort":"auto","products":[]},{"id":"recent","kind":"recent","title":"Yeni Gelen Ürünler","description":"","visible":true,"count":15,"sort":"auto","products":[]}]'::jsonb from unnest(array['live','draft']) stage;

-- Old rows retain their known detail creation date. New inserts get an actual arrival time.
alter table public.shop_products add column home_listed_at timestamptz;
alter table public.shop_products alter column home_listed_at set default now();

-- This view deliberately exposes only product slugs and confirmed sales totals.
create view shop_home_private.monthly_sales with (security_barrier=true) as
select i.product_slug, sum(i.quantity)::bigint sold
from public.shop_order_items i join public.shop_orders o on o.id=i.order_id
where o.status in ('paid','processing','shipped','completed') and i.quantity>0
and exists (select 1 from public.shop_payment_transactions t
  join public.shop_iyzico_checkout_sessions s on s.transaction_id=t.id
  where t.order_id=o.id and t.provider='iyzico' and t.status='paid'
    and t.provider_transaction_id is not null and s.owner_pilot=false
    and t.paid_at >= date_trunc('month',now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul'
    and t.paid_at <= now()
    and not exists(select 1 from public.shop_payment_refunds r where r.transaction_id=t.id and r.status not in ('failed','cancelled'))
    and not exists(select 1 from public.shop_iyzico_sandbox_receipts r where r.provider_payment_id=t.provider_transaction_id))
and exists (select 1 from public.shop_products p where p.slug=i.product_slug and p.is_active and p.visibility='published')
group by i.product_slug;
revoke all on shop_home_private.monthly_sales from public;
grant select on shop_home_private.monthly_sales to anon,authenticated;

create function public.shop_home_feed(preview boolean default false) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare layout public.shop_home_layouts%rowtype; catalog jsonb;
begin
  select * into strict layout from public.shop_home_layouts where stage='live';
  if layout.design='collections' or preview then
    with ratings as (
      select product_slug,count(*) n,round(avg(rating),1) stars from public.product_reviews
      where status='approved' group by product_slug
    ), discounts as (
      select product_slug,jsonb_agg(jsonb_build_object('type',discount_type,'value',discount_value,
        'starts',starts_on::timestamp at time zone 'Europe/Istanbul',
        'ends',(ends_on+1)::timestamp at time zone 'Europe/Istanbul')) offers
      from public.shop_campaigns where enabled and coupon_code is null
        and discount_type in ('percent','new_price') and discount_value>0
        and (usage_limit is null or used_count<usage_limit)
        and starts_on <= (now() at time zone 'Europe/Istanbul')::date
        and ends_on >= (now() at time zone 'Europe/Istanbul')::date
      group by product_slug
    )
    select coalesce(jsonb_agg(jsonb_build_object('slug',p.slug,'title',p.title,'collection',p.collection,
      'price',p.price_per_sqm,'unit',case when p.collection='tul' then 'metre'
        when p.collection in ('aksesuar','accessory') then 'adet' else 'm²' end,
      'photo',d.image_paths[1],'stock',d.stock_qty,'created',coalesce(p.home_listed_at,d.created_at),
      'sold',coalesce(s.sold,0),'stars',r.stars,'reviews',coalesce(r.n,0),'offers',coalesce(c.offers,'[]'::jsonb))
      order by p.slug),'[]'::jsonb) into catalog
    from public.shop_products p left join public.shop_product_details d on d.slug=p.slug
    left join ratings r on r.product_slug=p.slug left join discounts c on c.product_slug=p.slug
    left join shop_home_private.monthly_sales s on s.product_slug=p.slug
    where p.is_active and p.visibility='published' and p.price_per_sqm>0
      and (d.display_status is null or d.display_status='published');
  end if;
  return jsonb_build_object('design',layout.design,'sections',layout.sections,'products',catalog,'now',now());
end $$;
revoke all on function public.shop_home_feed(boolean) from public;
grant execute on function public.shop_home_feed(boolean) to anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('shop-home-banners','shop-home-banners',true,5242880,array['image/jpeg','image/png','image/webp','image/avif']);
create policy home_banner_upload on storage.objects for insert to authenticated with check (
  bucket_id='shop-home-banners' and exists(select 1 from public.admin_access a
    where a.user_id=(select auth.uid()) and a.role in ('admin','owner'))
);
