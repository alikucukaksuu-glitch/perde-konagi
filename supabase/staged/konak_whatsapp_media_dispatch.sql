-- Media metadata and owner-only gates; provider sending disabled at edge until separately approved.
-- Private metadata only; never retain customer file bytes.
create table if not exists konak_wa.erp_media_dispatch (
  id uuid primary key,
  organization_id uuid not null,
  actor_id uuid not null,
  bucket text not null check(bucket in ('0850','0501')),
  contact text not null check(contact ~ '^[0-9]{8,15}$'),
  digest text not null check(digest ~ '^[a-f0-9]{64}$'),
  kind text not null check(kind in ('image','video','document')),
  state text not null default 'pending' check(state in ('pending','accepted','rejected','unknown')),
  provider_id text,
  order_id uuid,
  created_at timestamptz not null default now()
);
alter table konak_wa.erp_media_dispatch enable row level security;
revoke all on konak_wa.erp_media_dispatch from public, anon, authenticated;
grant select,insert,update on konak_wa.erp_media_dispatch to service_role;
grant usage on schema konak_wa to service_role;


create or replace function public.konak_wa_media_eligibility_v1(p_org uuid,p_user uuid,p_bucket text,p_contact text,p_order uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare ctx jsonb; selected_order record; phone_key text;
begin
  if not exists(select 1 from public.erp_members where organization_id=p_org and user_id=p_user and role='owner') then
    return jsonb_build_object('code',403);
  end if;
  if p_bucket not in ('0850','0501') or p_bucket is null or p_contact is null or p_contact !~ '^[0-9]{8,15}$' then return jsonb_build_object('code',400); end if;
  if p_order is not null then
    if p_contact !~ '^90[0-9]{10}$' then return jsonb_build_object('code',400); end if;
    select id,order_number,customer_name,customer_phone,status,order_type into selected_order from public.erp_orders
      where id=p_order and organization_id=p_org;
    if not found or selected_order.status in ('cancelled','voided') or selected_order.order_type is distinct from 'order' then return jsonb_build_object('code',404); end if;
    phone_key:=substring(p_contact from 3);
    if regexp_replace(coalesce(selected_order.customer_phone,''),'[^0-9]','','g') not in (phone_key,'0'||phone_key,'90'||phone_key,'0090'||phone_key) then return jsonb_build_object('code',403); end if;
    ctx:=public.konak_wa_erp_conversations_v1(p_org,p_user,p_bucket,null,p_contact)->'customer_context';
    if ctx->>'state' is distinct from 'matched' or lower(btrim(coalesce(ctx->>'name',''))) is distinct from lower(btrim(coalesce(selected_order.customer_name,''))) then return jsonb_build_object('code',403); end if;
    if not exists(select 1 from jsonb_array_elements(coalesce(ctx->'orders','[]'::jsonb)) o where o->>'number'=selected_order.order_number::text) then return jsonb_build_object('code',403); end if;
    if (select count(*) from public.erp_orders where organization_id=p_org and order_number=selected_order.order_number)<>1 then return jsonb_build_object('code',409); end if;
  end if;
  return public.konak_wa_erp_manual_reply_v1(p_org,p_user,p_bucket,p_contact,null,null);
end $fn$;
revoke all on function public.konak_wa_media_eligibility_v1(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.konak_wa_media_eligibility_v1(uuid,uuid,text,text,uuid) to service_role;

create or replace function public.konak_wa_media_reserve_v1(p_org uuid,p_user uuid,p_bucket text,p_contact text,p_id uuid,p_digest text,p_kind text,p_order uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare eligibility jsonb; existing konak_wa.erp_media_dispatch%rowtype; inserted integer;
begin
  eligibility:=public.konak_wa_media_eligibility_v1(p_org,p_user,p_bucket,p_contact,p_order);
  if p_order is not null and p_kind is distinct from 'document' then return jsonb_build_object('code',400); end if;
  if eligibility->>'state' is distinct from 'ready' then return eligibility; end if;
  insert into konak_wa.erp_media_dispatch(id,organization_id,actor_id,bucket,contact,digest,kind,order_id)
  values(p_id,p_org,p_user,p_bucket,p_contact,p_digest,p_kind,p_order) on conflict(id) do nothing;
  get diagnostics inserted=row_count;
  if inserted=1 then return jsonb_build_object('code',200,'state','reserved'); end if;
  select * into existing from konak_wa.erp_media_dispatch where id=p_id;
  if existing.organization_id is distinct from p_org or existing.actor_id is distinct from p_user
     or existing.bucket is distinct from p_bucket or existing.contact is distinct from p_contact
     or existing.digest is distinct from p_digest or existing.kind is distinct from p_kind or existing.order_id is distinct from p_order then
    return jsonb_build_object('code',409);
  end if;
  return jsonb_build_object('code',200,'state',existing.state,'provider_id',existing.provider_id);
end $$;

create or replace function public.konak_wa_media_finish_v1(p_id uuid,p_org uuid,p_user uuid,p_bucket text,p_contact text,p_state text,p_provider_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if p_state not in ('accepted','rejected','unknown') or (p_state='accepted' and (p_provider_id is null or length(p_provider_id)>512)) then return jsonb_build_object('code',400); end if;
  update konak_wa.erp_media_dispatch set state=p_state,provider_id=case when p_state='accepted' then p_provider_id end
  where id=p_id and organization_id=p_org and actor_id=p_user and bucket=p_bucket and contact=p_contact and state='pending';
  if not found then return jsonb_build_object('code',409); end if;
  return jsonb_build_object('code',200,'state',p_state);
end $$;
revoke all on function public.konak_wa_media_reserve_v1(uuid,uuid,text,text,uuid,text,text,uuid) from public,anon,authenticated;
revoke all on function public.konak_wa_media_finish_v1(uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.konak_wa_media_reserve_v1(uuid,uuid,text,text,uuid,text,text,uuid) to service_role;
grant execute on function public.konak_wa_media_finish_v1(uuid,uuid,uuid,text,text,text,text) to service_role;
