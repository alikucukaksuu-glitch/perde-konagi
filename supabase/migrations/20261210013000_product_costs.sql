create table shop_pricing.product_costs (
 slug text primary key references public.shop_products(slug),
 costs jsonb not null, revision bigint not null,
 updated_by uuid not null, updated_at timestamptz not null default now()
);
revoke all on shop_pricing.product_costs from public, anon, authenticated;
alter table shop_pricing.product_costs enable row level security;

create function public.shop_product_costs(p_slug text, p_costs jsonb default null,p_revision bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing shop_pricing.product_costs%rowtype; actor uuid:=auth.uid(); entry record;
begin
 if not exists(select from public.admin_access where user_id=actor and role in ('owner','admin')) then
   raise exception 'Yönetici yetkisi gerekli' using errcode='42501';
 end if;
 if p_costs is not null then
   perform 1 from public.shop_products where slug=p_slug for update;
   if not found then raise exception 'Ürün bulunamadı'; end if;
 end if;
 select * into existing from shop_pricing.product_costs where slug=p_slug;
 if p_costs is null then return jsonb_build_object('costs',existing.costs,'revision',coalesce(existing.revision,0)); end if;
 if p_revision is distinct from coalesce(existing.revision,0) then raise exception 'Maliyet kaydı güncellendi. Yeniden yükleyin.'; end if;
 if jsonb_typeof(p_costs)<>'object' then raise exception 'Maliyet biçimi geçersiz'; end if;
 for entry in select * from jsonb_each(p_costs) loop
   if entry.key not in ('fabric','mechanism','labor','packaging','shipping','other','commission','vat') or
      jsonb_typeof(entry.value)<>'number' then raise exception 'Maliyet alanı geçersiz'; end if;
   if entry.value::numeric<0 or entry.value::numeric>10000000 or
      (entry.key in ('commission','vat') and entry.value::numeric>100) then raise exception 'Maliyet aralık dışında'; end if;
 end loop;
 insert into shop_pricing.product_costs(slug,costs,revision,updated_by)
 values(p_slug,p_costs,p_revision+1,actor)
 on conflict(slug) do update set costs=excluded.costs,revision=excluded.revision,updated_by=actor,updated_at=now();
 return jsonb_build_object('costs',p_costs,'revision',p_revision+1);
end;
$$;
revoke all on function public.shop_product_costs(text,jsonb,bigint) from public,anon;
grant execute on function public.shop_product_costs(text,jsonb,bigint) to authenticated;
