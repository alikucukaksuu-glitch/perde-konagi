create table public.shop_campaign_countdown (
  id smallint primary key check (id = 1),
  enabled boolean not null default false,
  message text not null check (char_length(btrim(message)) between 1 and 140),
  ends_at timestamptz,
  updated_at timestamptz not null default now(),
  check (not enabled or ends_at is not null)
);

alter table public.shop_campaign_countdown enable row level security;

revoke all on public.shop_campaign_countdown from public, anon, authenticated;
grant select on public.shop_campaign_countdown to anon, authenticated;
grant update (enabled, message, ends_at, updated_at) on public.shop_campaign_countdown to authenticated;

create policy "Read countdown settings"
  on public.shop_campaign_countdown for select
  to anon, authenticated
  using (id = 1);

create policy "Manage countdown as store administrator"
  on public.shop_campaign_countdown for update
  to authenticated
  using (exists (
    select 1 from public.admin_access a
    where a.user_id = (select auth.uid()) and a.role in ('owner', 'admin')
  ))
  with check (exists (
    select 1 from public.admin_access a
    where a.user_id = (select auth.uid()) and a.role in ('owner', 'admin')
  ));

insert into public.shop_campaign_countdown (id, message)
values (1, 'Uygun kredi kartlarına 12 aya varan taksit');
