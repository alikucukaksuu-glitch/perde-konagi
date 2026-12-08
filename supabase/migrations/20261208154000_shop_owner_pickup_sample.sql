-- A private, single-use store-pickup offer. The invoice uses its stable request ID.
create table public.shop_owner_pickup_offers (
  request_id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id),
  product_slug text not null references public.shop_products(slug),
  title text not null,
  unit_cents integer not null check (unit_cents = 2000),
  pickup_address text not null,
  enabled boolean not null default true
);
alter table public.shop_owner_pickup_offers enable row level security;
revoke all on public.shop_owner_pickup_offers from public, anon, authenticated;
grant select on public.shop_owner_pickup_offers to service_role;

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
      else
        if coalesce(item.width_cm,0) not between 50 and 280 or coalesce(item.height_cm,0) not between 50 and 280
           or item.width_cm <> trunc(item.width_cm) or item.height_cm <> trunc(item.height_cm) then
          return jsonb_build_object('status','invalid_cart');
        end if;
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
  if total_cents > 2147483647 then return jsonb_build_object('status','invalid_cart'); end if;

  insert into public.shop_orders(customer_id,status,currency,total_amount,checkout_shipping_amount)
    values(p_customer_id,'pending_payment','TRY',total_cents::numeric/100,shipping_cents::numeric/100)
    returning id into order_id;
  if is_pickup then
    update public.shop_orders set customer_note = 'Mağazadan teslim numune · ' || sample.pickup_address where id = order_id;
  end if;
  insert into public.shop_order_items(order_id,product_slug,product_title,width_cm,height_cm,options,quantity,unit_price,line_total)
    select order_id,x.slug,case when is_pickup then sample.title else product.title end,x.width_cm,x.height_cm,x.options,x.quantity,
      x.unit_cents::numeric/100,x.unit_cents::numeric*x.quantity/100
    from jsonb_to_recordset(p_items) as x(slug text,width_cm numeric,height_cm numeric,quantity integer,unit_cents integer,options jsonb)
    join public.shop_products product on product.slug=x.slug;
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

CREATE OR REPLACE FUNCTION public.shop_fulfillment_after_paid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare cfg public.shop_fulfillment_settings%rowtype; ful public.shop_order_fulfillment%rowtype;
begin
 if new.status <> 'paid' or (tg_op='UPDATE' and old.status='paid') then return new; end if;
 select * into cfg from public.shop_fulfillment_settings where id=1;
 if not found then return new; end if;
 select * into ful from public.shop_order_fulfillment where order_id=new.order_id;
 if not found or ful.recipient_name is null or ful.recipient_phone is null
    or ful.delivery_address='{}'::jsonb or ful.shipping_fee is null then return new; end if;
 if cfg.auto_invoice_after_paid and cfg.invoice_enabled and cfg.invoice_provider<>'unselected'
    and ful.invoice_recipient_verified and ful.invoice_recipient_kind is not null then
  insert into public.shop_invoices(order_id,invoice_kind,provider,status)
  values(new.order_id,ful.invoice_recipient_kind,cfg.invoice_provider,'queued')
  on conflict(order_id,invoice_kind) do nothing;
 end if;
 if cfg.auto_shipping_after_paid and cfg.shipping_enabled and not exists (
   select 1 from public.shop_checkout_documents d
    where d.order_id = new.order_id and d.delivery->>'fulfillment' = 'store_pickup'
 ) then
  insert into public.shop_shipments(order_id,provider,status,shipping_fee)
  values(new.order_id,cfg.shipping_provider,'queued',ful.shipping_fee)
  on conflict(order_id,provider) do nothing;
 end if;
 return new;
end $function$;
