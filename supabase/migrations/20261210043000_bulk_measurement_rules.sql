create table shop_pricing.rule_history(
 id bigint generated always as identity primary key,batch uuid not null,slug text not null,actor uuid not null,
 changed_at timestamptz not null default now(),reason text not null,previous jsonb not null,replacement jsonb not null,reverses bigint unique
);
revoke all on shop_pricing.rule_history from public,anon,authenticated;
alter table shop_pricing.rule_history enable row level security;
create function public.shop_update_measurements(changes jsonb,reason text,undo_batch uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); batch_id uuid:=gen_random_uuid(); rec record; m jsonb; n jsonb; k text; c text; base_step numeric; v numeric;
begin
 if not exists(select from public.admin_access where user_id=actor and role in ('owner','admin')) then raise exception 'Yönetici yetkisi gerekli' using errcode='42501';end if;
 if length(trim(coalesce(reason,''))) not between 1 and 500 then raise exception 'Açıklama gerekli';end if;
 if undo_batch is not null then
  select jsonb_agg(jsonb_build_object('slug',slug,'old',replacement,'new',previous,'source',id)) into changes from shop_pricing.rule_history where batch=undo_batch and reverses is null;
 elsif exists(select from jsonb_array_elements(changes) x where x?'source') then raise exception 'Geçersiz işlem';end if;
 if changes is null or jsonb_typeof(changes)<>'array' or jsonb_array_length(changes) not between 1 and 500
 or (select count(distinct x->>'slug') from jsonb_array_elements(changes) x)<>jsonb_array_length(changes) then raise exception 'Ürün listesi geçersiz';end if;
 for rec in select * from jsonb_to_recordset(changes) as x(slug text,old jsonb,new jsonb,source bigint) order by slug loop
  select coalesce(d.measurement_options,'{}'::jsonb),p.collection into m,c from public.shop_product_details d join public.shop_products p using(slug) where d.slug=rec.slug for update of d;
  if not found or m is distinct from rec.old then raise exception 'Önizlemeyi yenileyin';end if;
  n:=rec.new;
  if rec.source is null then
   if jsonb_typeof(n) is distinct from 'object' or (n-array['min_width','max_width','min_height','max_height','billing']) is distinct from (m-array['min_width','max_width','min_height','max_height','billing']) then raise exception 'Geçersiz ölçü ayarı';end if;
   foreach k in array array['min_width','max_width','min_height','max_height'] loop
    if n->k is distinct from m->k and (jsonb_typeof(n->k) is distinct from 'number' or (n->>k)::numeric<=0) then raise exception 'Ölçü sınırı geçersiz';end if;
   end loop;
   if (n->>'min_width')::numeric>(n->>'max_width')::numeric or (n->>'min_height')::numeric>(n->>'max_height')::numeric then raise exception 'Alt sınır üst sınırı aşıyor';end if;
   if n->'billing' is distinct from m->'billing' then
    base_step:=case c when 'plise' then .1 when 'ahsap-jaluzi' then .5 when 'zebra' then 1 when 'mat-stor' then 1 end;
    if base_step is null or jsonb_typeof(n->'billing') is distinct from 'object' then raise exception 'Kategoriye uygun olmayan ayar';end if;
    for k in select jsonb_object_keys(n->'billing') loop
     if k not in ('width_step','height_step','width_round','height_round','min_width','min_height','min_area') or jsonb_typeof(n->'billing'->k)<>'number' then raise exception 'Geçersiz kural';end if;
     v:=(n->'billing'->>k)::numeric;
     if v<0 or (k in ('width_step','height_step','width_round','height_round') and v<=0) or (k in ('width_step','height_step') and mod(v,base_step)<>0) then raise exception 'Çarpan veya adım geçersiz';end if;
    end loop;
   end if;
  elsif rec.source<>(select max(id) from shop_pricing.rule_history where slug=rec.slug) then raise exception 'Daha yeni değişiklik var';end if;
  update public.shop_product_details set measurement_options=n where slug=rec.slug;
  insert into shop_pricing.rule_history(batch,slug,actor,reason,previous,replacement,reverses) values(batch_id,rec.slug,actor,reason,m,n,rec.source);
 end loop;return batch_id;
end;$$;
revoke all on function public.shop_update_measurements(jsonb,text,uuid) from public,anon;
grant execute on function public.shop_update_measurements(jsonb,text,uuid) to authenticated;
