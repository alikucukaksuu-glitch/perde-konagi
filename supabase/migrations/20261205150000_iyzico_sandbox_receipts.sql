create table public.shop_iyzico_sandbox_receipts (
  conversation_id uuid primary key,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  provider_payment_id text unique,
  paid_cents integer not null check (paid_cents > 0),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  check ((provider_payment_id is null) = (confirmed_at is null))
);
alter table public.shop_iyzico_sandbox_receipts enable row level security;
revoke all on public.shop_iyzico_sandbox_receipts from public, anon, authenticated;
grant select, insert, update on public.shop_iyzico_sandbox_receipts to service_role;

create function public.shop_confirm_iyzico_sandbox_receipt(
  p_conversation uuid, p_token_hash text, p_payment text, p_paid_cents integer
) returns boolean
language plpgsql security invoker
set search_path = ''
as $$
declare receipt public.shop_iyzico_sandbox_receipts%rowtype;
begin
  if p_payment is null or length(p_payment) not between 1 and 128 then
    return false;
  end if;
  select * into receipt from public.shop_iyzico_sandbox_receipts
    where conversation_id = p_conversation and token_hash = p_token_hash
    for update;
  if not found or receipt.paid_cents is distinct from p_paid_cents then
    return false;
  end if;
  if receipt.provider_payment_id is not null then
    return receipt.provider_payment_id = p_payment;
  end if;
  update public.shop_iyzico_sandbox_receipts
    set provider_payment_id = p_payment, confirmed_at = now()
    where conversation_id = p_conversation;
  return true;
exception when unique_violation then
  return false;
end;
$$;
revoke execute on function public.shop_confirm_iyzico_sandbox_receipt(uuid,text,text,integer) from public, anon, authenticated;
grant execute on function public.shop_confirm_iyzico_sandbox_receipt(uuid,text,text,integer) to service_role;
