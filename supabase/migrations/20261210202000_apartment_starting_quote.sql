-- Return a reproducible starting configuration using published, in-stock models.
create function public.shop_apartment_starting_quote(p_package uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 pkg public.shop_apartment_packages%rowtype;
 requirement record;
 product record;
 option_set jsonb;
 candidate jsonb;
 winner jsonb;
 cheapest numeric;
 price numeric;
 gross numeric:=0;
 defaults jsonb:='{}';
begin
 select * into pkg from public.shop_apartment_packages where id=p_package;
 if not found then return null; end if;
 for requirement in select * from (values ('tul',pkg.tulle_count),('guneslik',pkg.shade_count),('fon',pkg.drape_count)) v(category,qty) where qty>0 loop
  cheapest:=null;
  winner:=null;
  if not (requirement.category=any(pkg.allowed_categories)) then return null; end if;
  for product in
    select p.slug,d.measurement_options as limits,t.pleats,t.sewings
    from public.shop_products p join public.shop_product_details d using(slug)
    left join public.tul_product_config t using(slug)
    where p.is_active and p.visibility='published' and d.display_status='published'
      and p.collection=requirement.category and coalesce(d.stock_qty,requirement.qty)>=requirement.qty
      and (cardinality(pkg.allowed_slugs)=0 or p.slug=any(pkg.allowed_slugs))
    order by p.slug
  loop
   for option_set in
    with recursive fields as (
      select key,value,row_number() over(order by key) as idx
      from jsonb_each(coalesce(product.limits#>'{collection_pricing,choices}','{}'))
    ), combinations(idx,choices) as (
      values(0::bigint,'{}'::jsonb)
      union all
      select f.idx,c.choices||jsonb_build_object(f.key,v.key)
      from combinations c join fields f on f.idx=c.idx+1
      cross join lateral jsonb_each(f.value) v
      where coalesce((v.value->>'stock')::int,requirement.qty)>=requirement.qty
    )
    select jsonb_build_object('p_pleat',pleat,'p_sewing',sewing)
    from unnest(product.pleats) pleat cross join unnest(product.sewings) sewing where requirement.category='tul'
    union all
    select jsonb_build_object('p_pleat',factor,'p_selections',choices)
    from combinations cross join jsonb_array_elements(product.limits#>'{collection_pricing,pleats}') factor
    where idx=(select count(*) from fields) and requirement.category<>'tul'
   loop
    option_set:=option_set||jsonb_build_object('p_slug',product.slug,'p_width_cm',product.limits->'min_width','p_height_cm',product.limits->'min_height');
    if requirement.category='tul' then
      candidate:=public.tul_quote_product(product.slug,(option_set->>'p_width_cm')::numeric,(option_set->>'p_height_cm')::numeric,option_set->>'p_pleat',option_set->>'p_sewing',false,null,null);
    else
      candidate:=public.shop_collection_quote(product.slug,requirement.category,option_set,1);
    end if;
    price:=(candidate->>'unit_total')::numeric;
    if price>0 and (cheapest is null or price<cheapest) then cheapest:=price;winner:=option_set;end if;
   end loop;
  end loop;
  if cheapest is null then return null;end if;
  gross:=gross+cheapest*requirement.qty;
  defaults:=defaults||jsonb_build_object(requirement.category,jsonb_build_object('options',winner,'quantity',requirement.qty,'unit_total',cheapest));
 end loop;
 return jsonb_build_object('gross',gross,'discount',round(gross*pkg.discount_percent/100,2),'total',gross-round(gross*pkg.discount_percent/100,2),'defaults',defaults,'currency','TRY');
end $$;
revoke all on function public.shop_apartment_starting_quote(uuid) from public;
grant execute on function public.shop_apartment_starting_quote(uuid) to anon,authenticated;
