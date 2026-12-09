alter table public.shop_iyzico_direct_pilot_sessions
  drop constraint shop_iyzico_direct_pilot_sessions_state_check,
  add constraint shop_iyzico_direct_pilot_sessions_state_check
    check (state in ('initializing','awaiting','authorizing','paid','declined','insufficient_funds'));
