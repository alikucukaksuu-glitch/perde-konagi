alter table public.shop_order_items drop constraint shop_order_items_measurement_shape,
 add constraint shop_order_items_measurement_shape check (
 case when options ? 'accessory_unit' then
   width_cm is null and height_cm is null and not (options @> '{"p_fabric_only":true}'::jsonb)
   and case when options->>'accessory_unit'='metre' then
     options @? '$.p_length_cm ? (@.type() == "number" && @ > 0)'
   else coalesce(options->>'accessory_unit' in ('adet','takım','çift','paket'),false)
     and not (options ? 'p_length_cm') end
 when options @> '{"p_fabric_only":true}'::jsonb then
   width_cm is null and height_cm is null and options @? '$.p_fabric_m ? (@.type() == "number" && @ > 0)'
 else width_cm is not null and height_cm is not null and width_cm>0 and height_cm>0
   and width_cm<'Infinity'::numeric and height_cm<'Infinity'::numeric end);
