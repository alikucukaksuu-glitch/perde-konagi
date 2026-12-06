-- Run after the order-measurement migration. This test only writes temporary rows.
begin;
create temporary table test_order_lines (like public.shop_order_items including defaults including constraints);
insert into test_order_lines
  (order_id,product_slug,product_title,width_cm,height_cm,options,quantity,unit_price,line_total)
values
  (gen_random_uuid(),'wood','Ahşap',100.5,200,'{}',1,20,20),
  (gen_random_uuid(),'plise','Plise',65.1,110,'{}',1,30,30),
  (gen_random_uuid(),'fabric','Metrelik tül',null,null,'{"p_fabric_only":true,"p_fabric_m":3}',1,40,40);
do $$
begin
  begin
    update test_order_lines set height_cm=null where product_slug='wood';
    raise exception 'Tek ölçülü özel sipariş kabul edildi';
  exception when check_violation then null;
  end;
  begin
    update test_order_lines set options='{"p_fabric_only":true,"p_fabric_m":0}' where product_slug='fabric';
    raise exception 'Metresiz kumaş satırı kabul edildi';
  exception when check_violation then null;
  end;
  begin
    update test_order_lines set width_cm=50,height_cm=50 where product_slug='fabric';
    raise exception 'Dikimsiz kumaşa en ve boy yazılabildi';
  exception when check_violation then null;
  end;
end $$;
rollback;
