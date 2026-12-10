create function public.shop_apartment_preview_quote(p_package uuid,p_lines jsonb,p_coupon text default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 pkg public.shop_apartment_packages%rowtype; line jsonb; o jsonb; q jsonb;
 category text; slug text; qty int; stock int; width numeric; height numeric;
 amount numeric; gross numeric:=0; discount_base numeric:=0; discount numeric; fee numeric;
 minimum int; used int; eligible_units int; has_offer boolean; line_base numeric; running_base numeric:=0; previous_discount numeric:=0; cumulative_discount numeric; i integer; valid boolean; coupon_allowed text;
 quantities jsonb:='{}'; per_product jsonb:='{}'; totals jsonb:='{}'; result jsonb:='[]';
begin
 if not exists(select 1 from public.admin_access where user_id=(select auth.uid()) and role in ('owner','admin')) then raise exception 'Yönetim oturumu gerekli' using errcode='42501'; end if;
 select * into strict pkg from public.shop_apartment_packages where id=p_package;
 if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 50 then raise exception 'Paket içeriği geçersiz';end if;
 coupon_allowed:=case when pkg.allow_coupon then nullif(p_coupon,'') end;
 for line in select value from jsonb_array_elements(p_lines) loop
  o:=line->'options';slug:=o->>'p_slug';qty:=(line->>'quantity')::int;
  if qty is null or qty not between 1 and 20 or length(trim(coalesce(line->>'room',''))) not between 1 and 100 then raise exception 'Oda veya adet geçersiz';end if;
  select p.collection,d.stock_qty into strict category,stock from public.shop_products p join public.shop_product_details d using(slug)
   where p.slug=o->>'p_slug' and p.is_active and p.visibility='published' and d.display_status='published';
  if not(category=any(pkg.allowed_categories)) or (cardinality(pkg.allowed_slugs)>0 and not(slug=any(pkg.allowed_slugs))) then raise exception 'Paket için uygun olmayan ürün';end if;
  used:=coalesce((per_product->>slug)::int,0)+qty;
  if used>stock then raise exception 'Stok yetersiz';end if;
  per_product:=jsonb_set(per_product,array[slug],to_jsonb(used));
  width:=(o->>'p_width_cm')::numeric;height:=(o->>'p_height_cm')::numeric;
  if category='tul' then
   if coalesce((o->>'p_fabric_only')::boolean,false) then raise exception 'Paket için dikilmiş perde seçin';end if;
   q:=public.tul_quote_product(slug,width,height,o->>'p_pleat',o->>'p_sewing',false,null,o->>'p_lining_color');
  elsif category in ('fon','guneslik','aksesuar') then
   q:=public.shop_collection_quote(slug,category,o,qty);
  elsif category='plise' then
   q:=public.plise_quote_product(slug,width,height,o->>'p_fabric',o->>'p_profile',o->>'p_surface',o->>'p_mounting');
  elsif category='ahsap-jaluzi' then
   q:=public.wood_blind_quote_product(slug,width,height,o->>'p_color',o->>'p_system',o->>'p_surface');
  elsif category in ('zebra','mat-stor') then
   if width<>trunc(width) or height<>trunc(height) then raise exception 'Tam sayı ölçü girin'; end if;
   if category='zebra' and o ? 'p_etek_dilim' then
    q:=public.shop_quote_zebra_with_promo(slug,width::int,height::int,o->>'p_kasa_tip',o->>'p_kasa_renk',o->>'p_zincir',o->>'p_yon',o->>'p_boru',o->>'p_ayak',o->>'p_etek_dilim',o->>'p_etek_isleme',o->>'p_boncuk',coupon_allowed);
   else
    q:=public.shop_quote_with_promo(slug,width::int,height::int,o->>'p_kasa_tip',o->>'p_kasa_renk',o->>'p_zincir',o->>'p_yon',o->>'p_boru',o->>'p_ayak',coupon_allowed);
   end if;
  else raise exception 'Kategori desteklenmiyor';end if;
  amount:=(q->>'unit_total')::numeric;
  if amount is null or amount<=0 then raise exception 'Ürün fiyatı doğrulanamadı';end if;
  minimum:=case category when 'tul' then pkg.tulle_count when 'guneslik' then pkg.shade_count when 'fon' then pkg.drape_count else 0 end;
  used:=coalesce((quantities->>category)::int,0);
  eligible_units:=case when category=any(pkg.discounted_extra_categories) then qty else least(qty,greatest(0,minimum-used)) end;
  has_offer:=coalesce((q->>'discount_amount')::numeric,0)>0;
  line_base:=0;
  if not has_offer or (q->>'coupon_applied' is not null and pkg.allow_coupon) or (q->>'coupon_applied' is null and pkg.allow_campaign) then
    line_base:=eligible_units*amount;discount_base:=discount_base+line_base;
  end if;
  gross:=gross+qty*amount;
  quantities:=jsonb_set(quantities,array[category],to_jsonb(used+qty));
  totals:=jsonb_set(totals,array[category],to_jsonb(coalesce((totals->>category)::numeric,0)+qty*amount));
  result:=result||jsonb_build_array(jsonb_build_object('room',line->>'room','slug',slug,'category',category,'quantity',qty,'unit_total',amount,'line_total',qty*amount,'discount_basis',line_base));
 end loop;
 valid:=coalesce((quantities->>'tul')::int,0)>=pkg.tulle_count and coalesce((quantities->>'guneslik')::int,0)>=pkg.shade_count and coalesce((quantities->>'fon')::int,0)>=pkg.drape_count;
 discount:=case when valid then round(discount_base*pkg.discount_percent/100,2) else 0 end;
 for i in 0..jsonb_array_length(result)-1 loop
  running_base:=running_base+(result->i->>'discount_basis')::numeric;
  cumulative_discount:=case when valid then round(running_base*pkg.discount_percent/100,2) else 0 end;
  result:=jsonb_set(result,array[i::text],((result->i)-'discount_basis'::text)||jsonb_build_object('discount',cumulative_discount-previous_discount,'payable',(result->i->>'line_total')::numeric-cumulative_discount+previous_discount));
  previous_discount:=cumulative_discount;
 end loop;
 select case when gross-discount>=free_shipping_threshold then 0 else shipping_fee_under_threshold end into strict fee from public.shop_checkout_config where id=1;
 return jsonb_build_object('currency','TRY','lines',result,'categories',totals,'eligible',valid,'gross',gross,'discount',discount,'items_total',gross-discount,'shipping',fee,'grand_total',gross-discount+fee);
end $$;
revoke all on function public.shop_apartment_preview_quote(uuid,jsonb,text) from public,anon;
grant execute on function public.shop_apartment_preview_quote(uuid,jsonb,text) to authenticated;