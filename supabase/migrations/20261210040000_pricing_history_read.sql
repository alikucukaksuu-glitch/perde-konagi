create or replace function public.shop_price_history(p_limit integer default 100)
returns table(batch uuid, product_slug text, title text, actor uuid, changed_at timestamptz,
 reason text,before_price numeric,after_price numeric,can_undo boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select from public.admin_access where user_id=auth.uid() and role in ('owner','admin')) then
   raise exception 'Yönetici yetkisi gerekli' using errcode='42501';
 end if;
 return query select h.batch,h.product_slug,p.title,h.actor,h.changed_at,h.reason,h.before_price,h.after_price,
  h.reverses is null and not exists(select from shop_pricing.price_history newer where newer.product_slug=h.product_slug and newer.id>h.id)
 from shop_pricing.price_history h left join public.shop_products p on p.slug=h.product_slug
 order by h.id desc limit least(greatest(coalesce(p_limit,100),1),500);
end;
$$;
revoke all on function public.shop_price_history(integer) from public,anon;
grant execute on function public.shop_price_history(integer) to authenticated;
