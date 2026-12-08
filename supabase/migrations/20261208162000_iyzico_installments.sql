alter table public.shop_iyzico_checkout_sessions
  add column installment_totals_cents jsonb check (jsonb_typeof(installment_totals_cents) = 'object');

alter table public.shop_orders
  add column card_installments smallint,
  add column card_paid_amount numeric(14,2),
  add column card_financing_fee numeric(14,2) generated always as (card_paid_amount - total_amount) stored,
  add constraint shop_orders_valid_card_terms check (
    (card_installments is null and card_paid_amount is null)
    or (card_installments is not null and card_paid_amount is not null and
      ((card_installments in (1,2,3) and card_paid_amount = total_amount)
       or (card_installments in (6,9,12) and card_paid_amount > total_amount)))
  );

CREATE OR REPLACE FUNCTION public.shop_settle_iyzico_card_plan(p_transaction_id uuid, p_order_id uuid, p_provider_payment_id text, p_paid_cents integer, p_currency text, p_installments integer)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  payment public.shop_payment_transactions%rowtype;
  customer_order public.shop_orders%rowtype;
  plans jsonb;
  base_cents numeric;
  settled_at timestamptz := now();
begin
  if p_provider_payment_id is null or length(trim(p_provider_payment_id)) not between 1 and 128
    or p_installments is null or p_installments not in (1,2,3,6,9,12)
    or p_paid_cents is null or p_paid_cents <= 0 or p_currency is distinct from 'TRY' then
    return 'invalid_result';
  end if;

  -- Lock the order before the transaction so two attempts for one order serialize.
  select * into customer_order from public.shop_orders
    where id = p_order_id for update;
  if not found then return 'order_missing'; end if;

  select * into payment from public.shop_payment_transactions
    where id = p_transaction_id and order_id = p_order_id and provider = 'iyzico' for update;
  if not found then return 'transaction_mismatch'; end if;
  base_cents := customer_order.total_amount * 100;
  select installment_totals_cents into plans from public.shop_iyzico_checkout_sessions
    where transaction_id = p_transaction_id;
  if not found then return 'session_missing'; end if;
  if payment.currency is distinct from p_currency or trim(customer_order.currency) is distinct from p_currency
    or payment.amount * 100 is distinct from base_cents
    or (plans is null and (p_installments <> 1 or base_cents <> p_paid_cents))
    or (plans is not null and (plans -> p_installments::text) is distinct from to_jsonb(p_paid_cents))
    or (p_installments <= 3 and base_cents <> p_paid_cents)
    or (p_installments > 3 and base_cents >= p_paid_cents) then
    return 'amount_mismatch';
  end if;
  if payment.status = 'paid' then
    if payment.provider_transaction_id = p_provider_payment_id and
       (customer_order.card_installments is null or (customer_order.card_installments = p_installments and customer_order.card_paid_amount * 100 = p_paid_cents))
       then return 'already_paid'; end if;
    return 'provider_payment_mismatch';
  end if;
  if payment.provider_transaction_id is not null and payment.provider_transaction_id <> p_provider_payment_id then
    return 'provider_payment_mismatch';
  end if;
  if customer_order.status <> 'pending_payment' or payment.status not in ('created','pending_3ds','pending_confirmation')
     or exists (select 1 from public.shop_payment_transactions where order_id = p_order_id and status = 'paid') then
    return 'order_not_payable';
  end if;

  update public.shop_payment_transactions
    set provider_response = coalesce(provider_response, '{}'::jsonb) || jsonb_build_object(
      'card_installments', p_installments, 'card_paid_amount', p_paid_cents / 100.0,
      'card_financing_fee', (p_paid_cents - base_cents) / 100.0),
      status = 'paid', provider_transaction_id = p_provider_payment_id, paid_at = settled_at, updated_at = settled_at
    where id = p_transaction_id;
  update public.shop_orders set status = 'paid', card_installments=p_installments,
    card_paid_amount=p_paid_cents / 100.0 where id = p_order_id;
  insert into public.shop_payment_events(transaction_id, event_type, event_data)
    values (p_transaction_id, 'iyzico_payment_verified',
      jsonb_build_object('order_id', p_order_id, 'base_cents', base_cents, 'paid_cents', p_paid_cents, 'installments', p_installments, 'currency', p_currency));
  return 'paid';
exception when unique_violation then
  return 'provider_payment_already_used';
end;
$function$;

revoke all on function public.shop_settle_iyzico_card_plan(uuid,uuid,text,integer,text,integer) from public,anon,authenticated;
grant execute on function public.shop_settle_iyzico_card_plan(uuid,uuid,text,integer,text,integer) to service_role;

-- Preserve the original single-payment RPC for callbacks that are already in flight.
create or replace function public.shop_settle_verified_iyzico_payment(
  p_transaction_id uuid, p_order_id uuid, p_provider_payment_id text, p_paid_cents integer, p_currency text
) returns text language sql set search_path='' as $$
  select public.shop_settle_iyzico_card_plan(p_transaction_id,p_order_id,p_provider_payment_id,p_paid_cents,p_currency,1);
$$;
