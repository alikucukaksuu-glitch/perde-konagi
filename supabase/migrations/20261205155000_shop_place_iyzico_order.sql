alter table public.shop_payment_transactions add column checkout_request_hash text;
alter table public.shop_orders add column checkout_shipping_amount numeric(12,2)
  check (checkout_shipping_amount >= 0);

create function public.shop_place_verified_iyzico_order(
  p_customer_id uuid, p_request_id uuid, p_items jsonb, p_delivery jsonb,
  p_terms_version text, p_disclosure text, p_agreement text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  config public.shop_checkout_config%rowtype;
  payment public.shop_payment_transactions%rowtype;
  order_id uuid;
  transaction_id uuid;
  item record;
  subtotal_cents bigint := 0;
  shipping_cents bigint;
  total_cents bigint;
  invoice text;
  request_hash text;
begin
  select * into config from public.shop_checkout_config where id = 1 for share;
  if config.checkout_enabled is distinct from true then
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
    slug text, width_cm integer, height_cm integer, quantity integer, unit_cents integer, options jsonb
  ) loop
    if coalesce(item.quantity,0) not between 1 and 50 or coalesce(item.unit_cents,0) not between 1 and 100000000
      or coalesce(item.width_cm,0) not between 50 and 280 or coalesce(item.height_cm,0) not between 50 and 280
      or jsonb_typeof(item.options) is distinct from 'object'
      or not exists(select 1 from public.shop_products where slug = item.slug) then
      return jsonb_build_object('status','invalid_cart');
    end if;
    subtotal_cents := subtotal_cents + item.unit_cents::bigint * item.quantity;
  end loop;
  if config.free_shipping_threshold is null then
    return jsonb_build_object('status','shipping_unavailable');
  end if;
  shipping_cents := case when subtotal_cents >= config.free_shipping_threshold * 100 then 0
     else round(config.shipping_fee_under_threshold * 100)::bigint end;
  if shipping_cents is null or shipping_cents < 0 then
    return jsonb_build_object('status','shipping_unavailable');
  end if;
  total_cents := subtotal_cents + shipping_cents;
  if total_cents > 2147483647 then return jsonb_build_object('status','invalid_cart'); end if;

  insert into public.shop_orders(customer_id,status,currency,total_amount,checkout_shipping_amount)
    values(p_customer_id,'pending_payment','TRY',total_cents::numeric/100,shipping_cents::numeric/100)
    returning id into order_id;
  insert into public.shop_order_items(order_id,product_slug,product_title,width_cm,height_cm,options,quantity,unit_price,line_total)
    select order_id,x.slug,product.title,x.width_cm,x.height_cm,x.options,x.quantity,
      x.unit_cents::numeric/100,x.unit_cents::numeric*x.quantity/100
    from jsonb_to_recordset(p_items) as x(slug text,width_cm integer,height_cm integer,quantity integer,unit_cents integer,options jsonb)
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
$$;
revoke execute on function public.shop_place_verified_iyzico_order(uuid,uuid,jsonb,jsonb,text,text,text) from public, anon, authenticated;
grant execute on function public.shop_place_verified_iyzico_order(uuid,uuid,jsonb,jsonb,text,text,text) to service_role;
