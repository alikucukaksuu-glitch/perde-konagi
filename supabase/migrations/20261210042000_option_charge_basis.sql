create or replace function public.shop_collection_quote(p_slug text,p_collection text,p_options jsonb,p_quantity integer)
returns jsonb language plpgsql stable set search_path='' as $$
declare product public.shop_products%rowtype; details public.shop_product_details%rowtype;
 cfg jsonb; limits jsonb; unit text; widths numeric[]; w numeric; h numeric;
 factor numeric; length_cm numeric; unit_price numeric; metres numeric; chosen jsonb;
 fee_basis numeric; fee_rate numeric; actual_width numeric; actual_area numeric; total_fee numeric:=0; field text; selected text; option_record jsonb;
begin
 select * into product from public.shop_products where slug=p_slug and collection=p_collection
    and collection in ('guneslik','fon','aksesuar') and is_active and visibility='published';
 if not found then raise exception 'Ürün satışa kapalı'; end if;
 select * into details from public.shop_product_details where slug=p_slug and display_status='published';
 if not found or p_quantity is null or p_quantity not between 1 and 20 or details.stock_qty<p_quantity then
   raise exception 'Stok veya miktar geçersiz';
 end if;
 limits:=details.measurement_options; cfg:=limits->'collection_pricing';
 if cfg is null or jsonb_typeof(cfg)<>'object' or jsonb_typeof(p_options) is distinct from 'object' then
    raise exception 'Ürün fiyat ayarları eksik';
 end if;
 if p_quantity<coalesce((cfg->>'min_qty')::integer,1) then raise exception 'Minimum adet sağlanmadı'; end if;
 chosen:=coalesce(p_options->'p_selections','{}'::jsonb);
 if jsonb_typeof(chosen)<>'object' then raise exception 'Seçim geçersiz'; end if;
 for field in select jsonb_object_keys(chosen) loop
   if not coalesce((cfg->'choices') ? field,false) then raise exception 'Geçersiz seçenek'; end if;
 end loop;
 if p_collection='aksesuar' then
   unit:=cfg->>'unit';length_cm:=(p_options->>'p_length_cm')::numeric;
   unit_price:=shop_pricing.accessory_total(unit,product.price_per_sqm,1,1,length_cm,
       (cfg->>'min_length')::numeric,(cfg->>'max_length')::numeric,(cfg->>'length_step')::numeric);
 else
   if p_collection='fon' and cfg->>'method' is distinct from 'wide' then raise exception 'Kumaş hesap yöntemi onaylanmadı';end if;
   w:=(p_options->>'p_width_cm')::numeric;h:=(p_options->>'p_height_cm')::numeric;
   factor:=(p_options->>'p_pleat')::numeric;
   if factor is null or not coalesce((cfg->'pleats') @> jsonb_build_array(factor),false) or
      (p_collection='guneslik' and factor not in (1,2,2.5,3)) then raise exception 'Pile seçimi geçersiz';end if;
   widths:=array[w];
   if p_options->>'p_second_width_cm' is not null then
      if p_collection<>'fon' or not coalesce((cfg->>'double_panel')::boolean,false) then raise exception 'İki kanat seçilemez';end if;
      widths:=array_append(widths,(p_options->>'p_second_width_cm')::numeric);
   end if;
   select f.unit_price,f.fabric_metres into strict unit_price,metres from shop_pricing.fabric_quote(widths,h,
      (limits->>'min_width')::numeric,(limits->>'max_width')::numeric,
      (limits->>'min_height')::numeric,(limits->>'max_height')::numeric,factor,product.price_per_sqm,1) f;
 end if;
 actual_width:=case when widths is not null then (select sum(v) from unnest(widths) v) else length_cm end;
 actual_area:=actual_width*h/10000;
 for field in select jsonb_object_keys(coalesce(cfg->'choices','{}'::jsonb)) loop
   selected:=chosen->>field; option_record:=cfg->'choices'->field->selected;
   if option_record is null or jsonb_typeof(option_record)<>'object' or (option_record->>'stock')::integer<p_quantity then
      raise exception 'Seçenek geçersiz veya stok yetersiz';
   end if;
   fee_rate:=coalesce((option_record->>'fee')::numeric,0);
   fee_basis:=case coalesce(option_record->>'fee_type','fixed')
     when 'fixed' then 1 when 'per_item' then 1
     when 'metre' then coalesce(metres,length_cm/100)
     when 'area' then actual_area when 'actual_width' then actual_width/100
     when 'actual_area' then actual_area when 'billed_width' then actual_width/100
     when 'billed_area' then actual_area when 'percent' then unit_price/100
     else null end;
   if fee_basis is null then raise exception 'Seçenek ücreti için gerekli ölçü yok';end if;
   total_fee:=total_fee+round(fee_rate*fee_basis,2);
 end loop;
 return jsonb_build_object('slug',p_slug,'title',product.title,'width_cm',w,'height_cm',h,'widths_cm',widths,
   'length_cm',length_cm,'sale_unit',unit,'used_fabric_m',metres,'base',unit_price,'currency','TRY',
   'options',chosen,'extras',round(total_fee,2),'unit_total',unit_price+round(total_fee,2));
end;
$$;
