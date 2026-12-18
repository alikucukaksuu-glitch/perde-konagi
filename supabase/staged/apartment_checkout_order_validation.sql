CREATE OR REPLACE FUNCTION public.shop_place_verified_iyzico_order(p_customer_id uuid, p_request_id uuid, p_items jsonb, p_delivery jsonb, p_terms_version text, p_disclosure text, p_agreement text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  config public.shop_checkout_config%rowtype;
  sample public.shop_owner_pickup_offers%rowtype;
  is_pickup boolean;
  payment public.shop_payment_transactions%rowtype;
  order_id uuid;
  transaction_id uuid;
  item record;
  collection_name text;
  subtotal_cents bigint := 0;
  shipping_cents bigint;
  total_cents bigint;
  invoice text;
  request_hash text;
  package_id uuid;
  package_lines jsonb;
  package_quote jsonb;
begin
  select * into config from public.shop_checkout_config where id = 1 for share;
  select offer.* into sample from public.shop_owner_pickup_offers offer
    join public.admin_access access on access.user_id = offer.owner_id and access.role = 'owner'
    where offer.request_id = p_request_id and offer.owner_id = p_customer_id and offer.enabled
    for share of offer;
  is_pickup := found;
  if not is_pickup and config.checkout_enabled is distinct from true and not (
    config.iyzico_owner_pilot and exists (
      select 1 from public.admin_access where user_id = p_customer_id and role = 'owner'
    )
  ) then
    return jsonb_build_object('status', 'checkout_disabled');
  end if;
  if p_customer_id is null or p_request_id is null or jsonb_typeof(p_items) is distinct from 'array' then
    return jsonb_build_object('status', 'invalid_cart');
  end if;
  if jsonb_array_length(p_items) not between 1 and 50 or pg_column_size(p_items) > 100000 then
    return jsonb_build_object('status', 'invalid_cart');
  end if;
  if coalesce(length(p_terms_version),0) not between 1 and 100
      or coalesce(length(p_disclosure),0) not between 100 and 100000
      or coalesce(length(p_agreement),0) not between 100 and 100000 then
    return jsonb_build_object('status', 'invalid_documents');
  end if;
  if is_pickup and (p_items is distinct from jsonb_build_array(jsonb_build_object(
      'slug', sample.product_slug, 'quantity', 1, 'unit_cents', sample.unit_cents, 'width_cm', 10, 'height_cm', 10,
      'options', jsonb_build_object('p_slug', sample.product_slug, 'p_width_cm', 10, 'p_height_cm', 10, 'store_pickup_sample', true)))
      or p_delivery->>'fulfillment' is distinct from 'store_pickup'
      or p_delivery->>'address' is distinct from sample.pickup_address) then
    return jsonb_build_object('status','invalid_cart');
  end if;
  invoice := 'iyzico-' || p_customer_id || '-' || p_request_id;
  request_hash := encode(sha256(convert_to(jsonb_build_array(
    p_items,p_delivery,p_terms_version,p_disclosure,p_agreement
  )::text,'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(invoice, 0));
  select * into payment from public.shop_payment_transactions where invoice_id = invoice and provider = 'iyzico';
  if found then
    if payment.checkout_request_hash is distinct from request_hash then
      return jsonb_build_object('status','request_conflict');
    end if;
    return jsonb_build_object('status','existing','order_id',payment.order_id,'transaction_id',payment.id,'amount',payment.amount);
  end if;

  -- All package lines must form one eligible package; never trust a client discount.
  if exists(select 1 from jsonb_array_elements(p_items) v where (v->'options') ?| array['apartment_package_id','apartment_room']) then
    if is_pickup then return jsonb_build_object('status','invalid_cart'); end if;
    begin
      package_id := (p_items->0->'options'->>'apartment_package_id')::uuid;
      if package_id is null or exists(
        select 1 from jsonb_array_elements(p_items) v
        where (v->'options'->>'apartment_package_id')::uuid is distinct from package_id
          or (v->>'quantity')::integer is distinct from 1
          or (v->'options'->>'p_slug') is distinct from (v->>'slug')
          or length(btrim(coalesce(v->'options'->>'apartment_room',''))) not between 1 and 100
          or not exists(select 1 from public.shop_products p where p.slug=v->>'slug' and p.collection in ('tul','guneslik','fon'))
      ) then return jsonb_build_object('status','invalid_cart'); end if;
      select jsonb_agg(jsonb_build_object('room',btrim(v->'options'->>'apartment_room'),'quantity',1,
        'options',(v->'options')-'apartment_package_id'-'apartment_room') order by ord)
        into package_lines from jsonb_array_elements(p_items) with ordinality as e(v,ord);
      package_quote := public.shop_apartment_quote(package_id,package_lines,null);
      if (package_quote->>'eligible')::boolean is distinct from true
        or jsonb_array_length(package_quote->'lines') is distinct from jsonb_array_length(p_items)
        or exists(
          select 1 from jsonb_array_elements(p_items) with ordinality as e(v,ord)
          where (package_quote->'lines'->(ord::integer-1)->>'slug') is distinct from (v->>'slug')
             or ((package_quote->'lines'->(ord::integer-1)->>'payable')::numeric*100) is distinct from (v->>'unit_cents')::numeric
        ) then return jsonb_build_object('status','quote_changed');end if;
    exception when data_exception or raise_exception or no_data_found or too_many_rows then
      return jsonb_build_object('status','invalid_cart');
    end;
  end if;

  -- These prices and options must be supplied by the authenticated server-side quote.
  for item in select * from jsonb_to_recordset(p_items) as x(
    slug text, width_cm numeric, height_cm numeric, quantity integer, unit_cents integer, options jsonb
  ) loop
    if coalesce(item.quantity,0) not between 1 and 50 or coalesce(item.unit_cents,0) not between 1 and 100000000
      or jsonb_typeof(item.options) is distinct from 'object' then
      return jsonb_build_object('status','invalid_cart');
    end if;
    select collection into collection_name from public.shop_products where slug = item.slug;
    if not found or (item.options @> '{"p_fabric_only":true}'::jsonb and
         (collection_name <> 'tul' or item.width_cm is not null or item.height_cm is not null))
       or ((item.options->'p_width_cm') is not null and (item.options->>'p_width_cm')::numeric is distinct from item.width_cm)
       or ((item.options->'p_height_cm') is not null and (item.options->>'p_height_cm')::numeric is distinct from item.height_cm) then
      return jsonb_build_object('status','invalid_cart');
    end if;
    if is_pickup then
      subtotal_cents := sample.unit_cents;
      continue;
    end if;
    -- Reuse the same product limits, precision and mounting rules as the storefront.
    begin
      case collection_name
      when 'tul' then
        perform public.tul_quote_product(item.slug, item.width_cm, item.height_cm,
          item.options->>'p_pleat', item.options->>'p_sewing',
          item.options @> '{"p_fabric_only":true}'::jsonb, (item.options->>'p_fabric_m')::numeric,
          item.options->>'p_lining_color');
      when 'plise' then
        perform public.plise_quote_product(item.slug, item.width_cm, item.height_cm,
          item.options->>'p_fabric', item.options->>'p_profile', item.options->>'p_surface', item.options->>'p_mounting');
      when 'ahsap-jaluzi' then
        perform public.wood_blind_quote_product(item.slug, item.width_cm, item.height_cm,
          item.options->>'p_color', item.options->>'p_system', item.options->>'p_surface');
      when 'guneslik','fon','aksesuar' then
        if package_id is null then
          if ((public.shop_collection_quote(item.slug,collection_name,item.options,item.quantity)->>'unit_total')::numeric*100)
            is distinct from item.unit_cents then return jsonb_build_object('status','invalid_cart');end if;
        else
          perform public.shop_collection_quote(item.slug,collection_name,item.options,item.quantity);
        end if;
      when 'zebra','mat-stor' then
        if item.width_cm is null or item.height_cm is null or
           item.width_cm <> trunc(item.width_cm) or item.height_cm <> trunc(item.height_cm) then
          return jsonb_build_object('status','invalid_cart');
        end if;
        perform public.shop_quote_item(item.slug,item.width_cm::integer,item.height_cm::integer,
          coalesce(item.options->>'p_kasa_tip','acik'),coalesce(item.options->>'p_kasa_renk',''),
          coalesce(item.options->>'p_zincir','plastik'),coalesce(item.options->>'p_yon','sol'),
          coalesce(item.options->>'p_boru','standart'),coalesce(item.options->>'p_ayak','plastik'));
      else
        return jsonb_build_object('status','invalid_cart');
      end case;
    exception when data_exception or raise_exception then
      return jsonb_build_object('status','invalid_cart');
    end;
    subtotal_cents := subtotal_cents + item.unit_cents::bigint * item.quantity;
  end loop;
  if config.free_shipping_threshold is null then
    return jsonb_build_object('status','shipping_unavailable');
  end if;
  shipping_cents := case when is_pickup then 0 when subtotal_cents >= config.free_shipping_threshold * 100 then 0
     else round(config.shipping_fee_under_threshold * 100)::bigint end;
  if shipping_cents is null or shipping_cents < 0 then
    return jsonb_build_object('status','shipping_unavailable');
  end if;
  total_cents := subtotal_cents + shipping_cents;
  if package_id is not null and ((package_quote->>'items_total')::numeric*100 is distinct from subtotal_cents
     or (package_quote->>'shipping')::numeric*100 is distinct from shipping_cents
     or (package_quote->>'grand_total')::numeric*100 is distinct from total_cents) then
    return jsonb_build_object('status','quote_changed');
  end if;
  if total_cents > 2147483647 then return jsonb_build_object('status','invalid_cart'); end if;

  insert into public.shop_orders(customer_id,status,currency,total_amount,checkout_shipping_amount)
    values(p_customer_id,'pending_payment','TRY',total_cents::numeric/100,shipping_cents::numeric/100)
    returning id into order_id;
  if is_pickup then
    update public.shop_orders set customer_note = 'Mağazadan teslim numune · ' || sample.pickup_address where id = order_id;
  end if;
  insert into public.shop_order_items(order_id,product_slug,product_title,width_cm,height_cm,options,quantity,unit_price,line_total)
    select order_id,x.slug,case when is_pickup then sample.title else product.title end,x.width_cm,x.height_cm,
      case when product.collection='aksesuar' then (x.options-'accessory_unit')||jsonb_build_object('accessory_unit',detail.measurement_options#>>'{collection_pricing,unit}')
           else x.options-'accessory_unit' end ||
       jsonb_build_object('pricing_snapshot',jsonb_strip_nulls(jsonb_build_object(
          'unit_price',x.unit_cents::numeric/100,'product_rate',product.price_per_sqm,
          'production_width',x.width_cm,'production_height',x.height_cm,
          'billing_width',q.value->'billed_width_cm','billing_height',q.value->'billed_height_cm',
          'billed_sqm',coalesce(q.value->'billed_sqm',q.value->'sqm'),'fabric_metres',q.value->'used_fabric_m',
          'base_price',q.value->'base',
          'rules',detail.measurement_options))),x.quantity,
      x.unit_cents::numeric/100,x.unit_cents::numeric*x.quantity/100
    from jsonb_to_recordset(p_items) as x(slug text,width_cm numeric,height_cm numeric,quantity integer,unit_cents integer,options jsonb)
    join public.shop_products product on product.slug=x.slug
    left join public.shop_product_details detail on detail.slug=x.slug
    cross join lateral (select case
      when is_pickup then jsonb_build_object('base',sample.unit_cents::numeric/100)
      when product.collection in ('fon','guneslik','aksesuar') then public.shop_collection_quote(x.slug,product.collection,x.options,x.quantity)
      when product.collection='tul' then public.tul_quote_product(x.slug,x.width_cm,x.height_cm,x.options->>'p_pleat',x.options->>'p_sewing',x.options @> '{"p_fabric_only":true}'::jsonb,(x.options->>'p_fabric_m')::numeric,x.options->>'p_lining_color')
      when product.collection='plise' then public.plise_quote_product(x.slug,x.width_cm,x.height_cm,x.options->>'p_fabric',x.options->>'p_profile',x.options->>'p_surface',x.options->>'p_mounting')
      when product.collection='ahsap-jaluzi' then public.wood_blind_quote_product(x.slug,x.width_cm,x.height_cm,x.options->>'p_color',x.options->>'p_system',x.options->>'p_surface')
      else public.shop_quote_item(x.slug,x.width_cm::integer,x.height_cm::integer,coalesce(x.options->>'p_kasa_tip','acik'),coalesce(x.options->>'p_kasa_renk',''),coalesce(x.options->>'p_zincir','plastik'),coalesce(x.options->>'p_yon','sol'),coalesce(x.options->>'p_boru','standart'),coalesce(x.options->>'p_ayak','plastik')) end as value offset 0) q;
  if public.shop_capture_checkout_documents(order_id,p_customer_id,p_delivery,p_terms_version,p_disclosure,p_agreement)
     is distinct from 'captured' then
    raise exception 'checkout_document_capture_failed';
  end if;
  insert into public.shop_payment_transactions(order_id,provider,invoice_id,amount,currency,status,checkout_request_hash)
    values(order_id,'iyzico',invoice,total_cents::numeric/100,'TRY','created',request_hash)
    returning id into transaction_id;
  return jsonb_build_object('status','created','order_id',order_id,'transaction_id',transaction_id,'amount',total_cents::numeric/100);
end;
$function$;

-- Keep checkout RPC service-only; existing grants must not be broadened.
revoke all on function public.shop_place_verified_iyzico_order(uuid,uuid,jsonb,jsonb,text,text,text) from public,anon,authenticated;
grant execute on function public.shop_place_verified_iyzico_order(uuid,uuid,jsonb,jsonb,text,text,text) to service_role;
