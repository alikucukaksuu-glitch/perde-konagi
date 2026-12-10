-- Internal arithmetic used after loading trusted product limits and rates.
create schema if not exists shop_pricing;
revoke all on schema shop_pricing from public;
create function shop_pricing.dimension_cm(actual numeric, lower_limit numeric, upper_limit numeric,
    input_step numeric, billing_step numeric, billing_min numeric)
returns numeric language plpgsql immutable as $$
begin
    if actual is null or actual::text in ('NaN','Infinity','-Infinity') or
       lower_limit is null or upper_limit is null or lower_limit <= 0 or
       actual not between lower_limit and upper_limit then
        raise exception 'Ölçü % ile % cm arasında olmalıdır.', lower_limit, upper_limit;
    end if;
    if input_step is null or input_step <= 0 or mod(actual,input_step) <> 0 then
        raise exception 'Bu ürün % cm ölçü aralıklarını kabul etmektedir.', input_step;
    end if;
    if billing_step is null or billing_step <= 0 or billing_min is null or billing_min < 0 then
        raise exception 'Fiyatlandırma ayarları eksik.';
    end if;
    return greatest(billing_min,ceil(actual/billing_step)*billing_step);
end;
$$;

create function shop_pricing.area_quote(w numeric,h numeric,min_w numeric,max_w numeric,
    min_h numeric,max_h numeric,w_step numeric,h_step numeric,w_round numeric,h_round numeric,
    bill_min_w numeric,bill_min_h numeric,min_area numeric,rate numeric,qty integer)
returns table(production_width numeric,production_height numeric,billing_width numeric,
    billing_height numeric,calculated_area numeric,billed_area numeric,unit_price numeric,total numeric)
language plpgsql immutable as $$
begin
    if qty is null or qty < 1 or rate is null or rate < 0 or min_area is null or min_area < 0 then
        raise exception 'Fiyat, alan veya adet geçersiz.';
    end if;
    production_width := w;
    production_height := h;
    billing_width := shop_pricing.dimension_cm(w,min_w,max_w,w_step,w_round,bill_min_w);
    billing_height := shop_pricing.dimension_cm(h,min_h,max_h,h_step,h_round,bill_min_h);
    calculated_area := billing_width*billing_height/10000;
    billed_area := greatest(min_area,calculated_area);
    unit_price := round(billed_area*rate,2);
    total := unit_price*qty;
    return next;
end;
$$;

-- Wide fabrics: each array element is one panel's actual width.
create function shop_pricing.fabric_quote(widths numeric[], height_cm numeric,
    min_w numeric,max_w numeric,min_h numeric,max_h numeric,pleat numeric,rate numeric,qty integer)
returns table(fabric_metres numeric,unit_price numeric,total numeric)
language plpgsql immutable as $$
declare w numeric;
begin
    if cardinality(widths) is null or cardinality(widths) not between 1 and 2 or
       pleat is null or pleat <= 0 or rate is null or rate < 0 or qty is null or qty < 1 then
        raise exception 'Kanat, pile, fiyat veya adet geçersiz.';
    end if;
    perform shop_pricing.dimension_cm(height_cm,min_h,max_h,1,1,0);
    fabric_metres := 0;
    foreach w in array widths loop
        perform shop_pricing.dimension_cm(w,min_w,max_w,1,1,0);
        fabric_metres := fabric_metres+w*pleat/100;
    end loop;
    unit_price := round(fabric_metres*rate,2);
    total := unit_price*qty;
    return next;
end;
$$;

create function shop_pricing.accessory_total(sale_unit text,rate numeric,qty integer,min_qty integer,
    length_cm numeric,min_length numeric,max_length numeric,input_step numeric)
returns numeric language plpgsql immutable as $$
declare factor numeric := 1;
begin
    if min_qty is null or min_qty < 1 or qty is null or qty < min_qty or rate is null or rate < 0 then
        raise exception 'Birim fiyat veya sipariş miktarı geçersiz.';
    end if;
    if sale_unit = 'metre' then
        factor := shop_pricing.dimension_cm(length_cm,min_length,max_length,input_step,input_step,0)/100;
    elsif sale_unit is null or sale_unit not in ('adet','takım','paket','çift') then
        raise exception 'Satış birimi geçersiz.';
    end if;
    return round(rate*factor*qty,2);
end;
$$;
