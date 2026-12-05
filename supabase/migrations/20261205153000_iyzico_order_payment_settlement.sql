alter table public.shop_payment_transactions
  drop constraint shop_payment_transactions_provider_check,
  add constraint shop_payment_transactions_provider_check check (provider in ('qnbpay', 'iyzico'));

create unique index shop_iyzico_unique_provider_payment
  on public.shop_payment_transactions(provider_transaction_id)
  where provider = 'iyzico' and provider_transaction_id is not null;

create function public.shop_settle_verified_iyzico_payment(
  p_transaction_id uuid,
  p_order_id uuid,
  p_provider_payment_id text,
  p_paid_cents integer,
  p_currency text
) returns text
language plpgsql security invoker
set search_path = ''
as $$
declare
  payment public.shop_payment_transactions%rowtype;
  customer_order public.shop_orders%rowtype;
  settled_at timestamptz := now();
begin
  if p_provider_payment_id is null or length(trim(p_provider_payment_id)) not between 1 and 128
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
  if payment.currency is distinct from p_currency or trim(customer_order.currency) is distinct from p_currency
    or payment.amount * 100 is distinct from p_paid_cents::numeric
    or customer_order.total_amount * 100 is distinct from p_paid_cents::numeric then
    return 'amount_mismatch';
  end if;
  if payment.status = 'paid' then
    if payment.provider_transaction_id = p_provider_payment_id then return 'already_paid'; end if;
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
    set status = 'paid', provider_transaction_id = p_provider_payment_id, paid_at = settled_at, updated_at = settled_at
    where id = p_transaction_id;
  update public.shop_orders set status = 'paid' where id = p_order_id;
  insert into public.shop_payment_events(transaction_id, event_type, event_data)
    values (p_transaction_id, 'iyzico_payment_verified',
      jsonb_build_object('order_id', p_order_id, 'paid_cents', p_paid_cents, 'currency', p_currency));
  return 'paid';
exception when unique_violation then
  return 'provider_payment_already_used';
end;
$$;

revoke execute on function public.shop_settle_verified_iyzico_payment(uuid,uuid,text,integer,text) from public, anon, authenticated;
grant execute on function public.shop_settle_verified_iyzico_payment(uuid,uuid,text,integer,text) to service_role;
