grant usage on schema shop_pricing to anon,authenticated,service_role;
revoke all on shop_pricing.price_history from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.plise_quote_product(p_slug text, p_width_cm numeric, p_height_cm numeric, p_fabric text, p_profile text, p_surface text, p_mounting text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare p public.shop_products%rowtype; d public.shop_product_details%rowtype; c public.plise_product_config%rowtype; a numeric; billed numeric; fee numeric; old_fee_area numeric; q record;
begin
 select * into p from public.shop_products where slug=p_slug and collection='plise' and is_active and visibility='published';
 if not found then raise exception 'Ürün satışa kapalı' using errcode='22023'; end if;
 select * into d from public.shop_product_details where slug=p_slug and display_status='published' and coalesce(stock_qty,1)>0;
 if not found then raise exception 'Ürün stokta değil veya yayında değil' using errcode='22023';end if;
 select * into c from public.plise_product_config where slug=p_slug;
 if not found then raise exception 'Ürün seçenekleri tanımlanmamış' using errcode='22023';end if;
 if p_width_cm is null or p_height_cm is null or
 p_width_cm<coalesce((d.measurement_options->>'min_width')::numeric,20) or
 p_width_cm>coalesce((d.measurement_options->>'max_width')::numeric,200) or
 p_height_cm<coalesce((d.measurement_options->>'min_height')::numeric,20) or
 p_height_cm>coalesce((d.measurement_options->>'max_height')::numeric,200) or
 p_width_cm<>round(p_width_cm,1) or p_height_cm<>round(p_height_cm,1)
 then raise exception 'Ölçü geçersiz: En ve boy izin verilen aralıkta, en fazla 1 ondalık basamak olmalı' using errcode='22023';end if;
 if not (p_fabric=any(c.fabrics) and p_profile=any(c.profiles) and p_surface=any(c.surfaces) and p_mounting=any(c.mountings))
 then raise exception 'Geçersiz plise ürün seçimi' using errcode='22023';end if;
 fee:=case p_mounting when 'Vidalı' then 0 when 'Yapışkanlı' then c.adhesive_fee when 'Vida + Yapışkanlı' then c.combined_fee else null end;
 if fee is null then raise exception 'Montaj ücreti henüz belirlenmedi' using errcode='22023';end if;
 a:=round(p_width_cm*p_height_cm/10000,4);old_fee_area:=greatest(a,c.minimum_area);
 select * into strict q from shop_pricing.area_quote(p_width_cm,p_height_cm,coalesce((d.measurement_options->>'min_width')::numeric,20),coalesce((d.measurement_options->>'max_width')::numeric,200),coalesce((d.measurement_options->>'min_height')::numeric,20),coalesce((d.measurement_options->>'max_height')::numeric,200),
 .1,.1,5,5,0,0,greatest(1,c.minimum_area),p.price_per_sqm,1);
 billed:=q.billed_area;
 return jsonb_build_object('slug',p_slug,'title',p.title,'width_cm',p_width_cm,'height_cm',p_height_cm,
 'billed_width_cm',q.billing_width,'billed_height_cm',q.billing_height,'sqm',a,'billed_sqm',billed,'unit_total',q.unit_price+round(fee*old_fee_area,2),'base',round(p.price_per_sqm*billed,2),
 'mounting_fee',round(fee*old_fee_area,2),'currency','TRY','options',jsonb_build_object('fabric',p_fabric,'profile',p_profile,'surface',p_surface,'mounting',p_mounting));
end;$function$;
CREATE OR REPLACE FUNCTION public.shop_quote_item(p_slug text, p_width_cm integer, p_height_cm integer, p_kasa_tip text DEFAULT 'acik'::text, p_kasa_renk text DEFAULT ''::text, p_zincir text DEFAULT 'plastik'::text, p_yon text DEFAULT 'sol'::text, p_boru text DEFAULT 'standart'::text, p_ayak text DEFAULT 'plastik'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_product public.shop_products%rowtype; v_detail public.shop_product_details%rowtype;
q record; v_billed_width integer; v_sqm numeric; v_base numeric;v_metal numeric;v_pipe numeric;v_kasa numeric;v_total numeric;
begin
 if p_width_cm is null or p_height_cm is null then raise exception 'Invalid dimensions' using errcode='22023';end if;
 if p_kasa_tip not in ('acik','klasik','renkli') or p_zincir not in ('plastik','metal') or p_yon not in ('sol','sag') or p_boru not in ('standart','jumbo') or p_ayak not in ('plastik','metal') then raise exception 'Invalid option' using errcode='22023';end if;
 if (p_kasa_tip='acik' and coalesce(p_kasa_renk,'')<>'')
 or(p_kasa_tip='klasik' and p_kasa_renk not in ('Beyaz','Krem'))
 or(p_kasa_tip='renkli' and p_kasa_renk not in ('Gri','Antrasit','Kahve')) then raise exception 'Invalid cassette color' using errcode='22023';end if;
 select * into v_product from public.shop_products where slug=p_slug and collection in ('zebra','mat-stor') and is_active=true and visibility='published';
 if not found then raise exception 'Product not found' using errcode='22023';end if;
 select * into v_detail from public.shop_product_details where slug=p_slug and display_status='published';
 if found then
   if v_detail.stock_qty=0 then raise exception 'Product out of stock' using errcode='22023';end if;
   if p_width_cm < coalesce((v_detail.measurement_options->>'min_width')::integer,50)
      or p_width_cm > coalesce((v_detail.measurement_options->>'max_width')::integer,280)
      or p_height_cm < coalesce((v_detail.measurement_options->>'min_height')::integer,50)
      or p_height_cm > coalesce((v_detail.measurement_options->>'max_height')::integer,280)
    then raise exception 'Dimensions outside product limits' using errcode='22023';end if;
 end if;
 select * into strict q from shop_pricing.area_quote(p_width_cm,p_height_cm,
  coalesce((v_detail.measurement_options->>'min_width')::numeric,50),coalesce((v_detail.measurement_options->>'max_width')::numeric,280),
  coalesce((v_detail.measurement_options->>'min_height')::numeric,50),coalesce((v_detail.measurement_options->>'max_height')::numeric,280),
  1,1,10,10,100,200,2,v_product.price_per_sqm,1);
 v_billed_width:=q.billing_width; v_sqm:=q.billed_area; v_base:=q.unit_price;
 v_metal=case when p_zincir='metal' then 105 else 0 end;
 v_pipe=case when p_boru='jumbo' then round(p_width_cm::numeric/100*200,2) else 0 end;
 v_kasa=case p_kasa_tip when 'klasik' then round(p_width_cm::numeric/100*140,2) when 'renkli' then round(p_width_cm::numeric/100*170,2) else 0 end;
 v_total=v_base+v_metal+v_pipe+v_kasa;
 return jsonb_build_object('slug',v_product.slug,'title',v_product.title,'width_cm',p_width_cm,'height_cm',p_height_cm,'billed_height_cm',q.billing_height,'billed_width_cm',v_billed_width,'sqm',v_sqm,'currency','TRY','price_per_sqm',v_product.price_per_sqm,'base',v_base,'chain_fee',v_metal,'pipe_fee',v_pipe,'cassette_fee',v_kasa,'unit_total',v_total,'options',jsonb_build_object('kasaTip',p_kasa_tip,'kasaRenk',p_kasa_renk,'zincir',p_zincir,'yon',p_yon,'boru',p_boru,'ayak',p_ayak));
end;$function$;
CREATE OR REPLACE FUNCTION public.tul_quote_product(p_slug text, p_width_cm numeric, p_height_cm numeric, p_pleat text, p_sewing text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare p public.shop_products%rowtype;d public.shop_product_details%rowtype;c public.tul_product_config%rowtype;ix int; factor numeric;used_m numeric;fee numeric;
begin
 select * into p from public.shop_products where slug=p_slug and collection='tul' and visibility='published' and is_active;
 if not found then raise exception 'Tül perde satışa kapalı' using errcode='22023';end if;
 select * into d from public.shop_product_details where slug=p_slug and display_status='published' and coalesce(stock_qty,1)>0;
 if not found then raise exception 'Tül perde yayında değil veya stokta yok' using errcode='22023';end if;
 select * into c from public.tul_product_config where slug=p_slug;
 if not found then raise exception 'Tül özelleştirmeleri henüz belirlenmedi' using errcode='22023';end if;
 if p_width_cm is null or p_height_cm is null or p_width_cm<>trunc(p_width_cm) or p_height_cm<>trunc(p_height_cm)
 or p_width_cm < coalesce((d.measurement_options->>'min_width')::numeric,80)
 or p_width_cm > coalesce((d.measurement_options->>'max_width')::numeric,600)
 or p_height_cm < coalesce((d.measurement_options->>'min_height')::numeric,80)
 or p_height_cm > coalesce((d.measurement_options->>'max_height')::numeric,280)
 then raise exception 'Tül ölçüleri yalnızca 1 cm adımlarla girilebilir ve ürün ölçü sınırlarında olmalıdır' using errcode='22023';end if;
 ix:=array_position(c.pleats,p_pleat);
 if ix is null or not p_sewing=any(c.sewings) then raise exception 'Geçersiz pile veya dikim seçimi' using errcode='22023';end if;
 factor:=c.pleat_factors[ix];
 if factor is null or factor<1 or factor>6 then raise exception 'Pile katsayısı geçersiz' using errcode='22023';end if;
 used_m:=(p_width_cm/100)*factor;
 fee:=case when p_sewing='Rustik / Halkalı Dikim' then c.rustic_fee_try else 0 end;
 return jsonb_build_object('slug',p_slug,'title',p.title,'width_cm',p_width_cm,'height_cm',p_height_cm,
 'used_fabric_m',used_m,'pleat_factor',factor,'unit_total',round(used_m*p.price_per_sqm+fee,2),
 'base',round(used_m*p.price_per_sqm,2),'sewing_fee',fee,'currency','TRY','options',jsonb_build_object('pleat',p_pleat,'sewing',p_sewing));
end $function$;
CREATE OR REPLACE FUNCTION public.wood_blind_quote_product(p_slug text, p_width_cm numeric, p_height_cm numeric, p_color text, p_system text, p_surface text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare p public.shop_products%rowtype;d public.shop_product_details%rowtype;c public.wood_blind_product_config%rowtype;area numeric;billed numeric;fee numeric; old_fee_area numeric; q record;
begin
 select * into p from public.shop_products where slug=p_slug and collection='ahsap-jaluzi' and is_active and visibility='published';
 if not found then raise exception 'Ahşap jaluzi ürünü satışa kapalı' using errcode='22023';end if;
 select * into d from public.shop_product_details where slug=p_slug and display_status='published' and coalesce(stock_qty,1)>0;
 if not found then raise exception 'Ürün stokta değil veya yayında değil' using errcode='22023';end if;
 select * into c from public.wood_blind_product_config where slug=p_slug;
 if not found then raise exception 'Ahşap jaluzi seçenekleri tanımlanmamış' using errcode='22023';end if;
 if p_width_cm is null or p_height_cm is null
 or p_width_cm<coalesce((d.measurement_options->>'min_width')::numeric,30)
 or p_width_cm>coalesce((d.measurement_options->>'max_width')::numeric,300)
 or p_height_cm<coalesce((d.measurement_options->>'min_height')::numeric,30)
 or p_height_cm>coalesce((d.measurement_options->>'max_height')::numeric,300)
 or p_width_cm*2<>trunc(p_width_cm*2) or p_height_cm*2<>trunc(p_height_cm*2)
 then raise exception 'Ölçüler yalnızca 0,5 cm aralıklarla girilebilir (30, 30,5, 31 gibi). 30,2 geçersizdir.' using errcode='22023';end if;
 if p_color is null or not p_color=any(c.colors) or p_system is null or not p_system=any(c.systems)
 or p_surface is null or not p_surface=any(c.surfaces)
 then raise exception 'Geçersiz ahşap jaluzi özelleştirme seçimi' using errcode='22023';end if;
 fee:=case when p_system='Kurdelalı Sistem' then c.ribbon_fee_sqm else 0 end;
 area:=round(p_width_cm*p_height_cm/10000,4);old_fee_area:=greatest(area,c.min_area_sqm);
 select * into strict q from shop_pricing.area_quote(p_width_cm,p_height_cm,coalesce((d.measurement_options->>'min_width')::numeric,30),coalesce((d.measurement_options->>'max_width')::numeric,300),coalesce((d.measurement_options->>'min_height')::numeric,30),coalesce((d.measurement_options->>'max_height')::numeric,300),
 .5,.5,5,5,0,0,greatest(1,c.min_area_sqm),p.price_per_sqm,1);
 billed:=q.billed_area;
 return jsonb_build_object('slug',p_slug,'title',p.title,'width_cm',p_width_cm,'height_cm',p_height_cm,
 'billed_width_cm',q.billing_width,'billed_height_cm',q.billing_height,'sqm',area,'billed_sqm',billed,'unit_total',q.unit_price+round(fee*old_fee_area,2),'base',round(p.price_per_sqm*billed,2),
 'system_fee',round(fee*old_fee_area,2),'currency','TRY','options',jsonb_build_object('color',p_color,'system',p_system,'surface',p_surface,'slat_mm',c.slat_mm));
end;$function$;
