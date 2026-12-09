create function public.shop_quote_zebra_with_promo(
p_slug text,p_width_cm integer,p_height_cm integer,p_kasa_tip text,p_kasa_renk text,p_zincir text,p_yon text,p_boru text,p_ayak text,
p_etek_dilim text,p_etek_isleme text,p_boncuk text,p_coupon_code text default ''
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare q jsonb; a numeric; d numeric; n numeric; b numeric; extra numeric;
begin
 if not exists(select 1 from public.shop_products where slug=p_slug and collection='zebra' and is_active and visibility='published') then raise exception 'Invalid zebra product' using errcode='22023';end if;
 if p_etek_dilim is null or (p_etek_dilim<>'' and p_etek_dilim !~ '^Model ([1-9]|1[0-2])$') or p_etek_isleme is null or p_etek_isleme not in ('','01 Anatolia','02 Saphire','03 Safranbolu','04 Buket','05 Avşa','06 Aspendos','07 Zambak','08 Topkapı','09 Bahar','10 Morgül','11 Antique','12 Paradise','13 Yaren','14 Mine','15 Sultan','16 Perge','17 Hanımeli','18 Didim','19 Damla','19 Gardenia') or p_boncuk is null or p_boncuk not in ('','İnci Beyaz Boncuk','İnci Krem Boncuk') then raise exception 'Invalid zebra trim option' using errcode='22023';end if;
 q:=public.shop_quote_with_promo(p_slug,p_width_cm,p_height_cm,p_kasa_tip,p_kasa_renk,p_zincir,p_yon,p_boru,p_ayak,p_coupon_code);
 a:=p_width_cm::numeric*p_height_cm/10000;
 d:=case when p_etek_dilim='' then 0 else round(a*50,2) end;
 n:=case when p_etek_isleme='' then 0 else round(a*500,2) end;
 b:=case when p_boncuk='' then 0 else round(a*100,2) end;
 extra:=d+n+b;
 return q || jsonb_build_object('trim_sqm',a,'etek_dilim_fee',d,'etek_isleme_fee',n,'boncuk_fee',b,'unit_total',(q->>'unit_total')::numeric+extra,'original_unit_total',(q->>'original_unit_total')::numeric+extra,'options',q->'options'||jsonb_build_object('p_etek_dilim',p_etek_dilim,'p_etek_isleme',p_etek_isleme,'p_boncuk',p_boncuk));
end;$$;
revoke all on function public.shop_quote_zebra_with_promo(text,integer,integer,text,text,text,text,text,text,text,text,text,text) from public;
grant execute on function public.shop_quote_zebra_with_promo(text,integer,integer,text,text,text,text,text,text,text,text,text,text) to anon,authenticated,service_role;
