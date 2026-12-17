CREATE OR REPLACE FUNCTION public.konak_wa_erp_conversations_v1(p_org uuid, p_user uuid, p_bucket text, p_before bigint, p_contact text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare rows jsonb; customer_context jsonb; phone_key text; customer_count bigint; matched_name text; matched_orders jsonb;
begin
  if not konak_wa.erp_can_read(p_org,p_user) then return jsonb_build_object('code',403); end if;
  if p_bucket is null or p_bucket not in ('0850','0501','pending') then return jsonb_build_object('code',400); end if;
  if p_contact is not null then
    select coalesce(jsonb_agg(jsonb_build_object('id',seq::text,'at',at,'direction',direction,'type',type,
      'body',body,'wamid',wamid) order by seq desc),'[]'::jsonb) into rows from (
        select * from konak_wa.erp_conversation_events(p_org,p_bucket)
        where contact=p_contact and (p_before is null or seq<p_before) order by seq desc limit 51
    ) page;
    -- Add read-only CRM context only to the initial page, for the ERP owner.
    if p_before is null and p_bucket in ('0850','0501') and
       exists(select 1 from public.erp_members m where m.organization_id=p_org and m.user_id=p_user and m.role='owner') then
      customer_context:=jsonb_build_object('state','unverified');
      if p_contact ~ '^90[0-9]{10}
  end if;
  with events as materialized (select * from konak_wa.erp_conversation_events(p_org,p_bucket) where contact is not null),
    groups as (
      select contact,max(seq) latest,count(*) total from events group by contact
      having p_before is null or max(seq)<p_before order by latest desc limit 26
    )
  select coalesce(jsonb_agg(jsonb_build_object('id',e.seq::text,'contact',e.contact,'at',e.at,'type',e.type,
    'body',e.body,'direction',e.direction,'count',g.total) order by e.seq desc),'[]'::jsonb)
    into rows from groups g join events e on e.seq=g.latest;
  return jsonb_build_object('code',200,'threads',rows-25,
    'next_cursor',case when jsonb_array_length(rows)=26 then rows->24->>'id' end);
end $function$
 and exists(
        select 1 from konak_wa.erp_conversation_events(p_org,p_bucket) e
        join konak_wa.inbox_routing route on route.event_sequence=e.seq
        where e.contact=p_contact and e.direction='inbound'
          and route.recipient_phone=case p_bucket when '0850' then '908508403881' else '905019415045' end
      ) then
        phone_key:=substring(p_contact from 3);
        select count(*) into customer_count from public.erp_customers c
          where c.organization_id=p_org and c.normalized_phone=phone_key;
        if customer_count=0 then
          customer_context:=jsonb_build_object('state','not_found');
        elsif customer_count>1 then
          customer_context:=jsonb_build_object('state','ambiguous');
        else
          select c.customer_name into matched_name from public.erp_customers c
            where c.organization_id=p_org and c.normalized_phone=phone_key;
          select coalesce(jsonb_agg(jsonb_build_object('number',o.order_number::text,'status',o.status,
            'type',o.order_type,'created_at',o.created_at,'delivery_date',o.delivery_date)
            order by o.created_at desc),'[]'::jsonb) into matched_orders
          from (
            select order_number,status,order_type,created_at,delivery_date
            from public.erp_orders
            where organization_id=p_org and nullif(btrim(matched_name),'') is not null
              and lower(btrim(customer_name))=lower(btrim(matched_name))
              and regexp_replace(coalesce(customer_phone,''),'[^0-9]','','g') in (phone_key,'0'||phone_key,'90'||phone_key,'0090'||phone_key)
            order by created_at desc limit 10
          ) o;
          customer_context:=jsonb_build_object('state','matched','name',matched_name,'orders',matched_orders);
        end if;
      end if;
    end if;
    return jsonb_build_object('code',200,'messages',rows-50,
      'next_cursor',case when jsonb_array_length(rows)=51 then rows->49->>'id' end)
      || case when customer_context is null then '{}'::jsonb else jsonb_build_object('customer_context',customer_context) end;
  end if;
  with events as materialized (select * from konak_wa.erp_conversation_events(p_org,p_bucket) where contact is not null),
    groups as (
      select contact,max(seq) latest,count(*) total from events group by contact
      having p_before is null or max(seq)<p_before order by latest desc limit 26
    )
  select coalesce(jsonb_agg(jsonb_build_object('id',e.seq::text,'contact',e.contact,'at',e.at,'type',e.type,
    'body',e.body,'direction',e.direction,'count',g.total) order by e.seq desc),'[]'::jsonb)
    into rows from groups g join events e on e.seq=g.latest;
  return jsonb_build_object('code',200,'threads',rows-25,
    'next_cursor',case when jsonb_array_length(rows)=26 then rows->24->>'id' end);
end $function$
;
