-- Staged migration: review and test before applying to production.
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
  created_at timestamptz not null default now()
);
alter table konak_wa.erp_media_dispatch enable row level security;
revoke all on konak_wa.erp_media_dispatch from public, anon, authenticated;
grant select,insert,update on konak_wa.erp_media_dispatch to service_role;
grant usage on schema konak_wa to service_role;

create or replace function public.konak_wa_media_reserve_v1(p_org uuid,p_user uuid,p_bucket text,p_contact text,p_id uuid,p_digest text,p_kind text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare eligibility jsonb; existing konak_wa.erp_media_dispatch%rowtype; inserted integer;
begin
  eligibility:=public.konak_wa_erp_manual_reply_v1(p_org,p_user,p_bucket,p_contact,null,null);
  if eligibility->>'state' is distinct from 'ready' then return eligibility; end if;
  insert into konak_wa.erp_media_dispatch(id,organization_id,actor_id,bucket,contact,digest,kind)
  values(p_id,p_org,p_user,p_bucket,p_contact,p_digest,p_kind) on conflict(id) do nothing;
  get diagnostics inserted=row_count;
  if inserted=1 then return jsonb_build_object('code',200,'state','reserved'); end if;
  select * into existing from konak_wa.erp_media_dispatch where id=p_id;
  if existing.organization_id is distinct from p_org or existing.actor_id is distinct from p_user
     or existing.bucket is distinct from p_bucket or existing.contact is distinct from p_contact
     or existing.digest is distinct from p_digest or existing.kind is distinct from p_kind then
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
revoke all on function public.konak_wa_media_reserve_v1(uuid,uuid,text,text,uuid,text,text) from public,anon,authenticated;
revoke all on function public.konak_wa_media_finish_v1(uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.konak_wa_media_reserve_v1(uuid,uuid,text,text,uuid,text,text) to service_role;
grant execute on function public.konak_wa_media_finish_v1(uuid,uuid,uuid,text,text,text,text) to service_role;
