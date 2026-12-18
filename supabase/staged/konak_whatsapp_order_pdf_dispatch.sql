-- Server-rendered A4 dispatch: no client access and no file bytes stored.
alter table konak_wa.erp_media_dispatch add column if not exists snapshot_digest text
  check(snapshot_digest is null or snapshot_digest ~ '^[a-f0-9]{64}$');
create unique index if not exists erp_media_order_snapshot_unique
 on konak_wa.erp_media_dispatch(organization_id,bucket,contact,order_id,snapshot_digest)
 where order_id is not null and snapshot_digest is not null;

create or replace function public.konak_wa_order_pdf_reserve_v1(p_org uuid,p_user uuid,p_bucket text,p_contact text,p_order uuid,p_snapshot_digest text,p_pdf_digest text)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare current_snapshot jsonb; existing konak_wa.erp_media_dispatch%rowtype; new_id uuid;
begin
 if p_order is null or p_snapshot_digest is null or p_snapshot_digest !~ '^[a-f0-9]{64}$'
    or p_pdf_digest is null or p_pdf_digest !~ '^[a-f0-9]{64}$' then return jsonb_build_object('code',400); end if;
 current_snapshot:=public.konak_wa_order_pdf_snapshot_v2(p_org,p_user,p_bucket,p_contact,p_order);
 if current_snapshot->>'code' is distinct from '200' or current_snapshot->>'state' is distinct from 'snapshot_ready'
   then return jsonb_build_object('code',coalesce((current_snapshot->>'code')::integer,403),'state','order_not_verified'); end if;
 if current_snapshot->>'snapshot_sha256' is distinct from p_snapshot_digest then return jsonb_build_object('code',409,'state','order_changed'); end if;
 if current_snapshot->>'send_state' is distinct from 'ready' then return jsonb_build_object('code',200,'state',current_snapshot->>'send_state'); end if;
 insert into konak_wa.erp_media_dispatch(id,organization_id,actor_id,bucket,contact,digest,kind,order_id,snapshot_digest)
 values(gen_random_uuid(),p_org,p_user,p_bucket,p_contact,p_pdf_digest,'document',p_order,p_snapshot_digest)
 on conflict do nothing returning id into new_id;
 if new_id is not null then return jsonb_build_object('code',200,'state','reserved','id',new_id); end if;
 select * into existing from konak_wa.erp_media_dispatch where organization_id=p_org and bucket=p_bucket and contact=p_contact and order_id=p_order and snapshot_digest=p_snapshot_digest;
 if not found then return jsonb_build_object('code',409,'state','reservation_conflict'); end if;
 -- No automatic retries, including after timeout, unknown outcome or a rejection.
 return jsonb_build_object('code',200,'state','already_recorded','dispatch_state',existing.state);
end $fn$;
revoke all on function public.konak_wa_order_pdf_reserve_v1(uuid,uuid,text,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.konak_wa_order_pdf_reserve_v1(uuid,uuid,text,text,uuid,text,text) to service_role;
