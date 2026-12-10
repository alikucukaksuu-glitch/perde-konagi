alter table public.shop_products drop constraint shop_products_collection_check,
 add constraint shop_products_collection_check check (collection in
 ('zebra','mat-stor','plise','ahsap-jaluzi','tul','guneslik','fon','aksesuar'));

create table shop_pricing.price_history (
 id bigint generated always as identity primary key,
 batch uuid not null, product_slug text not null, actor uuid not null,
 changed_at timestamptz not null default now(), reason text not null,
 before_price numeric not null, after_price numeric not null,
 reverses bigint unique references shop_pricing.price_history(id)
);
alter table shop_pricing.price_history enable row level security;

create function public.shop_change_prices(changes jsonb, reason text, undo_batch uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor_id uuid := auth.uid(); batch_id uuid := gen_random_uuid(); item record; current_price numeric;
begin
 if not exists(select 1 from public.admin_access where user_id=actor_id and role in ('owner','admin')) then
   raise exception 'Yönetici yetkisi gerekli' using errcode='42501';
 end if;
 if length(trim(coalesce(reason,''))) not between 1 and 500 then raise exception 'Açıklama gerekli'; end if;
 if undo_batch is not null then
   select jsonb_agg(jsonb_build_object('slug',product_slug,'old',after_price,'new',before_price,'source',id))
   into changes from shop_pricing.price_history where batch=undo_batch and reverses is null;
 elsif exists(select 1 from jsonb_array_elements(changes) a where a ? 'source') then
   raise exception 'Geçersiz işlem';
 end if;
 if jsonb_typeof(changes) is distinct from 'array' or coalesce(jsonb_array_length(changes),0) not between 1 and 500 then
   raise exception '1–500 ürün seçiniz';
 end if;
 if (select count(distinct a->>'slug') from jsonb_array_elements(changes) a) <> jsonb_array_length(changes) then
   raise exception 'Ürün listesi geçersiz';
 end if;
 for item in select * from jsonb_to_recordset(changes) as x(slug text,old numeric,new numeric,source bigint) order by slug loop
   select price_per_sqm into current_price from public.shop_products where slug=item.slug for update;
   if not found or item.old is distinct from current_price then raise exception 'Önizleme güncelliğini yitirdi'; end if;
   if item.new is null or item.new::text in ('Infinity','-Infinity','NaN') or item.new < 0 or item.new <> round(item.new,2) then raise exception 'Fiyat geçersiz'; end if;
   if item.source is not null and item.source<>(select max(id) from shop_pricing.price_history where product_slug=item.slug) then
     raise exception 'Ürünün daha yeni fiyat değişikliği var';
   end if;
   update public.shop_products set price_per_sqm=item.new where slug=item.slug;
   insert into shop_pricing.price_history(batch,product_slug,actor,reason,before_price,after_price,reverses)
   values(batch_id,item.slug,actor_id,trim(reason),item.old,item.new,item.source);
 end loop;
 return batch_id;
end;
$$;
revoke all on function public.shop_change_prices(jsonb,text,uuid) from public,anon;
grant execute on function public.shop_change_prices(jsonb,text,uuid) to authenticated;
