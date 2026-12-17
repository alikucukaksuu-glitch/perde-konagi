alter table konak_wa.staff_access add column if not exists can_text_0850 boolean not null default false;
alter table konak_wa.staff_access add column if not exists can_text_0501 boolean not null default false;

create or replace function public.konak_wa_erp_staff_permissions_v2(p_org uuid,p_actor uuid,p_target uuid,p_read boolean,p_text_0850 boolean,p_text_0501 boolean)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare a konak_wa.staff_access%rowtype; restricted boolean;
begin
 perform 1 from public.erp_members where organization_id=p_org and user_id=p_actor and role='owner' for share;
 if not found or not exists(select 1 from konak_wa.channels where organization_id=p_org and active) then return jsonb_build_object('code',403); end if;
 perform 1 from public.erp_members where organization_id=p_org and user_id=p_target and role='staff' for share;
 if not found then return jsonb_build_object('code',404); end if;
 restricted:=exists(select 1 from public.erp_member_branch_access where organization_id=p_org and user_id=p_target);
 if p_read is not null then
   if p_text_0850 is null or p_text_0501 is null or ((p_text_0850 or p_text_0501) and (not p_read or restricted)) then return jsonb_build_object('code',400); end if;
   insert into konak_wa.staff_access(organization_id,user_id,can_read,can_text_0850,can_text_0501)
     values(p_org,p_target,p_read,p_text_0850,p_text_0501)
     on conflict(organization_id,user_id) do update set can_read=excluded.can_read,can_text_0850=excluded.can_text_0850,can_text_0501=excluded.can_text_0501;
 elsif p_text_0850 is not null or p_text_0501 is not null then return jsonb_build_object('code',400);
 end if;
 select * into a from konak_wa.staff_access where organization_id=p_org and user_id=p_target;
 return jsonb_build_object('code',200,'can_read',coalesce(a.can_read,false),
 'can_text_0850',coalesce(a.can_read and a.can_text_0850 and not restricted,false),
 'can_text_0501',coalesce(a.can_read and a.can_text_0501 and not restricted,false),
 'branch_restricted',restricted,'can_media',false,'can_crm',false);
end $fn$;
revoke all on function public.konak_wa_erp_staff_permissions_v2(uuid,uuid,uuid,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.konak_wa_erp_staff_permissions_v2(uuid,uuid,uuid,boolean,boolean,boolean) to service_role;

CREATE OR REPLACE FUNCTION public.konak_wa_erp_staff_read_v1(p_org uuid, p_actor uuid, p_target uuid, p_read boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_read boolean;
begin
  perform 1 from public.erp_members where organization_id=p_org and user_id=p_actor and role='owner' for share;
  if not found or not exists(select 1 from konak_wa.channels where organization_id=p_org and active) then
    return jsonb_build_object('code',403);
  end if;

  perform 1 from public.erp_members where organization_id=p_org and user_id=p_target and role='staff' for share;
  if not found then return jsonb_build_object('code',404); end if;

  if p_read is not null then
    insert into konak_wa.staff_access(organization_id,user_id,can_read)
      values(p_org,p_target,p_read)
      on conflict(organization_id,user_id) do update set can_read=excluded.can_read,can_text_0850=case when excluded.can_read then konak_wa.staff_access.can_text_0850 else false end,can_text_0501=case when excluded.can_read then konak_wa.staff_access.can_text_0501 else false end;
  end if;
  select can_read into v_read from konak_wa.staff_access where organization_id=p_org and user_id=p_target;
  return jsonb_build_object('code',200,'can_read',coalesce(v_read,false));
end $function$
;
CREATE OR REPLACE FUNCTION public.konak_wa_erp_manual_reply_v1(p_org uuid, p_user uuid, p_bucket text, p_contact text, p_id uuid, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  phone text;
  credential text;
  last_incoming timestamptz;
  ready_state text;
  receipt konak_wa.erp_manual_replies%rowtype;
  response record;
  request_ref bigint;
begin
  if not exists(select 1 from public.erp_members m where m.organization_id=p_org and m.user_id=p_user and
    (m.role='owner' or (m.role='staff' and not exists(select 1 from public.erp_member_branch_access b where b.organization_id=p_org and b.user_id=p_user)
     and exists(select 1 from konak_wa.staff_access a where a.organization_id=p_org and a.user_id=p_user and a.can_read
       and case p_bucket when '0850' then a.can_text_0850 when '0501' then a.can_text_0501 else false end))))
    then return jsonb_build_object('code',403); end if;
  phone := case p_bucket when '0850' then '908508403881' when '0501' then '905019415045' end;
  if phone is null or p_contact is null or p_contact !~ '^[0-9]{8,15}$'
    then return jsonb_build_object('code',200,'state','unsupported'); end if;

  if p_id is not null then
    select * into receipt from konak_wa.erp_manual_replies
      where id=p_id and organization_id=p_org and actor_id=p_user and bucket=p_bucket and contact=p_contact;
    if found then
      if p_body is not null and receipt.body_hash<>extensions.digest(btrim(p_body),'sha256')
        then return jsonb_build_object('code',409); end if;
      if receipt.result is not null then return jsonb_build_object('code',200,'state',receipt.result); end if;
      select r.status_code,r.timed_out,case when r.content is json object then r.content::jsonb end as data
        into response from net._http_response r where r.id=receipt.request_id;
      if not found and receipt.created_at>now()-interval '25 seconds'
        then return jsonb_build_object('code',200,'state','pending'); end if;
      ready_state:=case
        when response.status_code=200 and response.data->>'status'='true'
          and nullif(response.data#>>'{data,id}','') is not null then 'accepted'
        when response.status_code between 400 and 499 and response.data->>'status'='false' then 'rejected'
        else 'unknown' end;
      update konak_wa.erp_manual_replies set result=ready_state where id=p_id and result is null;
      return jsonb_build_object('code',200,'state',ready_state);
    end if;
    if p_body is null then return jsonb_build_object('code',404); end if;
  end if;

  if not exists(select from konak_wa.erp_manual_reply_rates r
    where r.organization_id=p_org and r.bucket=p_bucket and r.verified_until>now())
    then return jsonb_build_object('code',200,'state','rate_unverified'); end if;

  select max(e.at) into last_incoming from konak_wa.erp_conversation_events(p_org,p_bucket) e
    where e.contact=p_contact and e.direction='inbound' and e.at<=now()
      and exists(select from konak_wa.events msg join konak_wa.inbox_routing route on route.event_sequence=msg.sequence
        where msg.sequence=e.seq and route.recipient_phone=phone
          and msg.channel_id='e6c556cc-fba4-4942-8309-72456df38ed4');
  if last_incoming is null or last_incoming<=now()-interval '24 hours'+interval '15 seconds'
    then return jsonb_build_object('code',200,'state','window_closed'); end if;
  if p_id is null then return jsonb_build_object('code',200,'state','ready'); end if;

  if char_length(btrim(p_body)) not between 1 and 4096 then return jsonb_build_object('code',400); end if;
  select decrypted_secret into credential from vault.decrypted_secrets where name='konak_netgsm_history_routing';
  if credential is null then return jsonb_build_object('code',503); end if;
  insert into konak_wa.erp_manual_replies(id,organization_id,actor_id,bucket,contact,body_hash)
    values(p_id,p_org,p_user,p_bucket,p_contact,extensions.digest(btrim(p_body),'sha256')) on conflict do nothing;
  if not found then return jsonb_build_object('code',409); end if;
  request_ref := net.http_post('https://whatsappapi.netgsm.com.tr/v1/netgsm/whatsapp/messages/text',
    jsonb_build_object('from',phone,'to',p_contact,'message',btrim(p_body)),
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Basic '||
      replace(encode(convert_to(credential,'UTF8'),'base64'),chr(10),'')),timeout_milliseconds:=10000);
  update konak_wa.erp_manual_replies set request_id=request_ref where id=p_id;
  return jsonb_build_object('code',200,'state','pending');
end $function$
;
