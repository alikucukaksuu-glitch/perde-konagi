-- Per-user ERP viewing state. Does not send Meta/Netgsm read receipts.
create table if not exists konak_wa.erp_read_events (
 organization_id uuid not null,
 user_id uuid not null,
 bucket text not null check(bucket in ('0850','0501','pending')),
 event_sequence bigint not null references konak_wa.events(sequence) on delete cascade,
 read_at timestamptz not null default now(),
 primary key(organization_id,user_id,bucket,event_sequence)
);
alter table konak_wa.erp_read_events enable row level security;
revoke all on konak_wa.erp_read_events from public,anon,authenticated;
grant select,insert on konak_wa.erp_read_events to service_role;

create or replace function public.konak_wa_erp_unread_v1(p_org uuid,p_user uuid,p_bucket text,p_contact text,p_sequences bigint[])
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare result jsonb; totals jsonb; changed integer:=0;
begin
 if not konak_wa.erp_can_read(p_org,p_user) then return jsonb_build_object('code',403); end if;
 if p_bucket is null or p_bucket not in ('0850','0501','pending') then return jsonb_build_object('code',400); end if;
 if p_sequences is not null then
   if p_contact is null or length(p_contact) not between 1 and 128 or cardinality(p_sequences) not between 1 and 50 then return jsonb_build_object('code',400); end if;
   insert into konak_wa.erp_read_events(organization_id,user_id,bucket,event_sequence)
     select distinct p_org,p_user,p_bucket,e.seq from konak_wa.erp_conversation_events(p_org,p_bucket) e
     where e.contact=p_contact and e.direction='inbound' and e.seq=any(p_sequences)
     on conflict do nothing;
   get diagnostics changed=row_count;
 end if;
 with unread as (
   select b.bucket,e.contact,count(*) n
   from (values ('0850'),('0501'),('pending')) b(bucket)
   cross join lateral konak_wa.erp_conversation_events(p_org,b.bucket) e
   where e.direction='inbound' and e.contact is not null and not exists(
     select 1 from konak_wa.erp_read_events r where r.organization_id=p_org and r.user_id=p_user and r.bucket=b.bucket and r.event_sequence=e.seq)
   group by b.bucket,e.contact
 )
 select coalesce(jsonb_object_agg(contact,n) filter(where bucket=p_bucket),'{}'::jsonb),
   jsonb_build_object('0850',coalesce(sum(n) filter(where bucket='0850'),0),'0501',coalesce(sum(n) filter(where bucket='0501'),0),'pending',coalesce(sum(n) filter(where bucket='pending'),0))
 into result,totals from unread;
 return jsonb_build_object('code',200,'counts',result,'totals',totals,'marked',changed);
end $fn$;
revoke all on function public.konak_wa_erp_unread_v1(uuid,uuid,text,text,bigint[]) from public,anon,authenticated;
grant execute on function public.konak_wa_erp_unread_v1(uuid,uuid,text,text,bigint[]) to service_role;
