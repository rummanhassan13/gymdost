-- New gyms wait until Nafaro's team activates them, and the free days count from that moment. Gyms that exist already stay open.
-- Also here: our own count of visits to the website, and of the days on which a gym's people open the dashboard.
set local search_path = gymdost, pg_temp;

alter table gyms
  add column approval text not null default 'open' check (approval in ('waiting','open','declined')),
  add column approved_at timestamptz,
  add column declined_reason text not null default '' check (length(declined_reason) <= 300),  -- only Nafaro's team sees it
  add column signup_source text not null default '';   -- which ad, website or page brought them
-- From here on a gym is shut unless something opens it on purpose.
alter table gyms alter column approval set default 'waiting';
create index gyms_not_open on gyms(created_at) where approval <> 'open';

-- The database itself gives nobody a role in a gym that isn't open, so no route can read or change anything in it.
create or replace function my_role() returns text language sql stable security definer set search_path = gymdost, pg_temp as $$
  select coalesce(
    (select role from staff where gym_id = app_gym_id() and user_id = app_user_id() and active),
    (select 'support' from support_access s join users u on u.id = s.admin_user_id and u.is_platform_admin and not u.disabled
      where s.gym_id = app_gym_id() and s.admin_user_id = app_user_id() and s.ended_at is null and s.expires_at > now() limit 1))
  from gyms where id = app_gym_id() and approval = 'open'
$$;

-- Visits to the website's own pages, added up by day. Only totals: no address, no browser, nothing that points to one person.
create table site_visits (
  day date not null, page text not null, source text not null, device text not null check (device in ('phone','computer')),
  visits int not null default 0,   -- arrivals from outside, or by typing the address
  views int not null default 0,    -- every page opened
  primary key (day, page, source, device)
);
-- Who opened a gym's dashboard on which day.
create table use_days (
  gym_id uuid not null references gyms(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  day date not null,
  primary key (gym_id, day, user_id)
);
create index use_days_day on use_days(day);
create index use_days_user on use_days(user_id);
-- No policies: only the server's own role reads and writes these.
alter table site_visits enable row level security;
alter table use_days enable row level security;
