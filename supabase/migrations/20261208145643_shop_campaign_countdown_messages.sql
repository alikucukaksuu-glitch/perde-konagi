alter table public.shop_campaign_countdown
  add column additional_messages text[] not null default '{}',
  add constraint shop_campaign_countdown_message_count
  check (
    cardinality(additional_messages) <= 4
    and array_position(additional_messages, null) is null
    and (additional_messages[1] is null or char_length(btrim(additional_messages[1])) between 1 and 140)
    and (additional_messages[2] is null or char_length(btrim(additional_messages[2])) between 1 and 140)
    and (additional_messages[3] is null or char_length(btrim(additional_messages[3])) between 1 and 140)
    and (additional_messages[4] is null or char_length(btrim(additional_messages[4])) between 1 and 140)
  );

grant update (additional_messages) on public.shop_campaign_countdown to authenticated;
