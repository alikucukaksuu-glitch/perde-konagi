-- Private, organization-scoped quota for explicit PDF preview requests.
create table if not exists konak_wa.erp_pdf_preview_quota (
 organization_id uuid primary key,
 minute_start timestamptz not null,
 minute_count integer not null check(minute_count between 1 and 3),
 day_start date not null,
 day_count integer not null check(day_count between 1 and 50)
);
alter table konak_wa.erp_pdf_preview_quota enable row level security;
revoke all on konak_wa.erp_pdf_preview_quota from public,anon,authenticated;
grant select,insert,update on konak_wa.erp_pdf_preview_quota to service_role;
create or replace function public.konak_wa_pdf_preview_quota_v1(p_org uuid,p_user uuid)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare m timestamptz:=date_trunc('minute',now()); d date:=(now() at time zone 'Europe/Istanbul')::date;
begin
 if not exists(select 1 from public.erp_members where organization_id=p_org and user_id=p_user and role='owner') then
  return jsonb_build_object('code',403);
 end if;
 insert into konak_wa.erp_pdf_preview_quota as q(organization_id,minute_start,minute_count,day_start,day_count)
 values(p_org,m,1,d,1)
 on conflict(organization_id) do update set
 minute_count=case when q.minute_start=m then q.minute_count+1 else 1 end,
 minute_start=m,
 day_count=case when q.day_start=d then q.day_count+1 else 1 end,
 day_start=d
 where (q.minute_start<>m or q.minute_count<3) and (q.day_start<>d or q.day_count<50);
 if not found then return jsonb_build_object('code',429); end if;
 return jsonb_build_object('code',200);
end $fn$;
revoke all on function public.konak_wa_pdf_preview_quota_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.konak_wa_pdf_preview_quota_v1(uuid,uuid) to service_role;
