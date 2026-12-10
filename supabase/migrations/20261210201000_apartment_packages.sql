create table public.shop_apartment_packages (
  id uuid primary key default gen_random_uuid(),
  layout text not null check (length(layout) between 1 and 24),
  title text not null check (length(title) between 1 and 100),
  display_order integer not null,
  active boolean not null default false,
  recommended boolean not null default false,
  cover_url text,
  tulle_count smallint not null check (tulle_count between 0 and 50),
  shade_count smallint not null check (shade_count between 0 and 50),
  drape_count smallint not null check (drape_count between 0 and 50),
  discount_percent numeric(5,2) not null check (discount_percent between 0 and 100),
  allowed_categories text[] not null default array['tul','guneslik','fon','zebra','mat-stor','plise','ahsap-jaluzi','aksesuar'],
  allowed_slugs text[] not null default '{}',
  discounted_extra_categories text[] not null default '{}',
  allow_coupon boolean not null default false,
  allow_campaign boolean not null default false,
  check (tulle_count + shade_count + drape_count between 1 and 50),
  check (discounted_extra_categories <@ allowed_categories)
);
alter table public.shop_apartment_packages enable row level security;
revoke all on public.shop_apartment_packages from public, anon, authenticated;
grant select on public.shop_apartment_packages to anon, authenticated;
grant insert, update, delete on public.shop_apartment_packages to authenticated;
create policy apartment_public_packages on public.shop_apartment_packages for select using(active);
create policy apartment_admin_packages on public.shop_apartment_packages for all to authenticated
using(exists(select 1 from public.admin_access where user_id=(select auth.uid()) and role in ('owner','admin')))
with check(exists(select 1 from public.admin_access where user_id=(select auth.uid()) and role in ('owner','admin')));

insert into public.shop_apartment_packages(layout,title,display_order,recommended,tulle_count,shade_count,drape_count,discount_percent) values
 ('1+1','Başlangıç Paketi',1,false,3,3,1,8),('2+1','Aile Paketi',2,true,4,4,1,10),
 ('3+1','Geniş Aile Paketi',3,false,5,5,2,12),('4+1','Konak Paketi',4,false,6,6,2,15);

create table public.shop_apartment_drafts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  package_id uuid not null references public.shop_apartment_packages(id) on delete cascade,
  selections jsonb not null check(jsonb_typeof(selections)='array' and jsonb_array_length(selections)<=50 and octet_length(selections::text)<=250000),
  saved_at timestamptz not null default now()
);
create index shop_apartment_drafts_customer on public.shop_apartment_drafts(customer_id);
alter table public.shop_apartment_drafts enable row level security;
revoke all on public.shop_apartment_drafts from public,anon,authenticated;
grant select,insert,update,delete on public.shop_apartment_drafts to authenticated;
create policy apartment_own_drafts on public.shop_apartment_drafts for all to authenticated
using(customer_id=(select auth.uid())) with check(customer_id=(select auth.uid()));
