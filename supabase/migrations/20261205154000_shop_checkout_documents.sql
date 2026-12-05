create table public.shop_checkout_documents (
  order_id uuid primary key references public.shop_orders(id) on delete restrict,
  delivery jsonb not null check (jsonb_typeof(delivery) = 'object'),
  terms_version text not null check (length(terms_version) between 1 and 100),
  disclosure text not null check (length(disclosure) between 100 and 100000),
  agreement text not null check (length(agreement) between 100 and 100000),
  acknowledged_at timestamptz not null default now()
);
create table public.shop_checkout_document_delivery_queue (
  order_id uuid primary key references public.shop_checkout_documents(order_id) on delete restrict,
  verified_event_id bigint not null unique references public.shop_payment_events(id) on delete restrict,
  queued_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.shop_checkout_documents enable row level security;
alter table public.shop_checkout_document_delivery_queue enable row level security;
revoke all on public.shop_checkout_documents, public.shop_checkout_document_delivery_queue from public, anon, authenticated;
grant select, insert on public.shop_checkout_documents to service_role;
grant select, insert, update on public.shop_checkout_document_delivery_queue to service_role;

create function public.shop_capture_checkout_documents(
  p_order_id uuid, p_customer_id uuid, p_delivery jsonb,
  p_terms_version text, p_disclosure text, p_agreement text
) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  customer_order public.shop_orders%rowtype;
  previous public.shop_checkout_documents%rowtype;
begin
  select * into customer_order from public.shop_orders where id = p_order_id for update;
  if not found or customer_order.customer_id is distinct from p_customer_id then
    return 'order_mismatch';
  end if;
  select * into previous from public.shop_checkout_documents where order_id = p_order_id;
  if found then
    if previous.delivery = p_delivery and previous.terms_version = p_terms_version
        and previous.disclosure = p_disclosure and previous.agreement = p_agreement then
      return 'already_captured';
    end if;
    return 'documents_already_captured';
  end if;
  if customer_order.status <> 'pending_payment' then return 'order_not_pending'; end if;
  if coalesce(jsonb_typeof(p_delivery), '') <> 'object'
      or length(p_delivery::text) > 4000
      or nullif(btrim(p_delivery->>'name'), '') is null
      or nullif(btrim(p_delivery->>'email'), '') is null
      or nullif(btrim(p_delivery->>'address'), '') is null then
    return 'invalid_delivery';
  end if;
  insert into public.shop_checkout_documents(order_id, delivery, terms_version, disclosure, agreement)
    values (p_order_id, p_delivery, p_terms_version, p_disclosure, p_agreement);
  return 'captured';
end;
$$;

create function public.shop_queue_verified_iyzico_documents()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if new.event_type = 'iyzico_payment_verified' then
    insert into public.shop_checkout_document_delivery_queue(order_id, verified_event_id)
      select documents.order_id, new.id
      from public.shop_checkout_documents documents
      join public.shop_payment_transactions payment on payment.order_id = documents.order_id
      where payment.id = new.transaction_id and payment.provider = 'iyzico' and payment.status = 'paid'
      on conflict (order_id) do nothing;
  end if;
  return new;
end;
$$;
create trigger shop_queue_verified_iyzico_documents
  after insert on public.shop_payment_events
  for each row when (new.event_type = 'iyzico_payment_verified')
  execute function public.shop_queue_verified_iyzico_documents();

revoke execute on function public.shop_capture_checkout_documents(uuid,uuid,jsonb,text,text,text),
  public.shop_queue_verified_iyzico_documents() from public, anon, authenticated;
grant execute on function public.shop_capture_checkout_documents(uuid,uuid,jsonb,text,text,text),
  public.shop_queue_verified_iyzico_documents() to service_role;
