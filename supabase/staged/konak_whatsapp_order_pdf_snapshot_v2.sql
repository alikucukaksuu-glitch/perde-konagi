-- Staged v2: legacy A4 parity metadata (no raw production notes, base prices or tokens).
-- Does not create a document, send a message, change an order, or grant staff access.
create or replace function public.konak_wa_order_pdf_snapshot_v2(p_org uuid,p_user uuid,p_bucket text,p_contact text,p_order uuid)
returns jsonb
language plpgsql security invoker set search_path=''
as $fn$
declare eligibility jsonb; payload jsonb; phone_key text; row_count integer; active_count integer;
begin
 if p_order is null or p_contact is null or p_contact !~ '^90[0-9]{10}$' or p_bucket is null or p_bucket not in ('0850','0501') then
  return jsonb_build_object('code',400);
 end if;
 if not exists(select 1 from public.erp_members where organization_id=p_org and user_id=p_user and role='owner') then
  return jsonb_build_object('code',403);
 end if;
 eligibility:=public.konak_wa_media_eligibility_v1(p_org,p_user,p_bucket,p_contact,p_order);
 if eligibility->>'code' is distinct from '200' or coalesce(eligibility->>'state','') not in ('ready','rate_unverified','window_closed') then
  return jsonb_build_object('code',coalesce((eligibility->>'code')::integer,403));
 end if;
 phone_key:=substring(p_contact from 3);
 with selected as (
  select o.* from public.erp_orders o
  where o.id=p_order and o.organization_id=p_org and o.order_type='new'
    and o.status not in ('cancelled','voided')
    and regexp_replace(coalesce(o.customer_phone,''),'[^0-9]','','g') in (phone_key,'0'||phone_key,'90'||phone_key,'0090'||phone_key)
    and (select count(*) from public.erp_customers c where c.organization_id=p_org and c.normalized_phone=phone_key)=1
    and exists(select 1 from public.erp_customers c where c.organization_id=p_org and c.normalized_phone=phone_key
      and lower(btrim(c.customer_name))=lower(btrim(o.customer_name)))
 ), line_data as (
  select i.id,i.created_at,i.category,i.product_name,i.width_cm,i.height_cm,i.quantity,i.unit_price,
   case when split_part(i.production_note,E'\n',1) ~* '^Özellikler:' then split_part(i.production_note,E'\n',1) else '' end as metadata
  from public.erp_order_items i join selected o on o.id=i.order_id and o.organization_id=i.organization_id
  where i.status is distinct from 'cancelled'
  order by i.created_at,i.id limit 501
 ), lines as (
  select count(*)::integer n,coalesce(jsonb_agg(jsonb_build_object(
   'category',category,'name',product_name,'width_cm',width_cm::text,'height_cm',height_cm::text,
   'quantity',quantity,'unit_price',unit_price::text,
   'pile',case when category in ('TÜL PERDE','FON PERDE','GÜNEŞLİK') then nullif(btrim(substring(metadata from '(?i)(?:^Özellikler:\s*|;\s*)Pile:\s*([^;\r\n]{1,40})(?:;|$)')),'') end,
   'wing_type',case when category='FON PERDE' then nullif(btrim(substring(metadata from '(?:^Özellikler:\s*|;\s*)Kanat Tipi:\s*([^;\r\n]{1,40})(?:;|$)')),'') end,
   'wing_size',case when category='FON PERDE' then nullif(btrim(substring(metadata from '(?:^Özellikler:\s*|;\s*)Kanat Ölçüsü:\s*([^;\r\n]{1,40})(?:;|$)')),'') end
  ) order by created_at,id),'[]'::jsonb) items from line_data
 )
 select jsonb_build_object(
  'schema_version',2,'order_id',o.id,'organization_id',o.organization_id,'order_number',o.order_number::text,
  'customer_name',o.customer_name,'contact',p_contact,'bucket',p_bucket,'order_date',o.created_at,
  'delivery_date',o.delivery_date,'updated_at',o.updated_at,'customer_note',o.customer_note,
  'company',jsonb_build_object('name',c.name,'phone',c.phone,'email',c.email,'website',c.website,'instagram',c.instagram),
  'branch',jsonb_build_object('id',b.id,'name',b.name,'phone',b.phone,'address',b.address),
  'branches',(select coalesce(jsonb_agg(jsonb_build_object('id',bb.id,'name',bb.name,'phone',bb.phone,'address',bb.address) order by bb.name,bb.id),'[]'::jsonb) from public.erp_branches bb where bb.organization_id=o.organization_id),
  'amounts',jsonb_build_object('subtotal',o.subtotal_amount::text,'discount_percent',o.discount_percent::text,
   'discount_amount',o.discount_amount::text,'total',o.total_amount::text,'paid',o.paid_amount::text,
   'remaining',greatest(0,o.total_amount-o.paid_amount)::text),'items',l.items
 ),1,l.n into payload,row_count,active_count
 from selected o join public.erp_organizations c on c.id=o.organization_id
 join public.erp_branches b on b.id=o.branch_id and b.organization_id=o.organization_id
 cross join lines l;
 if row_count is distinct from 1 then return jsonb_build_object('code',404); end if;
 if active_count<1 or active_count>500 then return jsonb_build_object('code',409,'state','unsupported_item_count'); end if;
 return jsonb_build_object('code',200,'state','snapshot_ready','send_state',eligibility->>'state',
  'snapshot',payload,'snapshot_sha256',encode(extensions.digest(convert_to(payload::text,'UTF8'),'sha256'),'hex'));
end $fn$;
revoke all on function public.konak_wa_order_pdf_snapshot_v2(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.konak_wa_order_pdf_snapshot_v2(uuid,uuid,text,text,uuid) to service_role;
