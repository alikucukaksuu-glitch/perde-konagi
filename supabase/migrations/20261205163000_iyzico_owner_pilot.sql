alter table public.shop_checkout_config add column iyzico_owner_pilot boolean not null default false;
alter table public.shop_iyzico_checkout_sessions add column owner_pilot boolean not null default false;

-- The service supplies the customer ID from the verified customer session.
do $$
declare body text;
old text := 'if config.checkout_enabled is distinct from true then';
replacement text := 'if config.checkout_enabled is distinct from true and not (
    config.iyzico_owner_pilot and exists (
      select 1 from public.admin_access where user_id = p_customer_id and role = ''owner''
    )
  ) then';
begin
  select pg_get_functiondef('public.shop_place_verified_iyzico_order(uuid,uuid,jsonb,jsonb,text,text,text)'::regprocedure)
    into body;
  if position(old in body) = 0 then raise exception 'checkout gate not found'; end if;
  execute replace(body,old,replacement);
end;
$$;
