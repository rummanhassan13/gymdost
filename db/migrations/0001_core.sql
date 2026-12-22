-- GymDost core schema.
-- Everything lives in the "gymdost" schema, which Supabase's public Data API does not expose.
-- Screens run as the restricted role "gymdost_app", so row-level security separates the gyms
-- inside the database. Sign-in, the clock, webhooks and door devices run as the owning role.

create schema if not exists gymdost;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'gymdost_app') then
    create role gymdost_app nologin nobypassrls;
  end if;
end $$;
do $$ begin execute format('grant gymdost_app to %I', current_user); end $$;
grant usage on schema gymdost to gymdost_app;

set local search_path = gymdost, pg_temp;

-- ---------- clock and request context ----------
-- app.now is only ever set by the test clock (see src/server/clock.ts).
create function app_now() returns timestamptz language sql stable as
$$ select coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now()) $$;
create function app_user_id() returns uuid language sql stable as
$$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create function app_gym_id() returns uuid language sql stable as
$$ select nullif(current_setting('app.gym_id', true), '')::uuid $$;

-- ---------- people who sign in ----------
create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  email text check (email = lower(email)),
  phone text check (phone ~ '^\+[0-9]{8,15}$'),
  password_hash text,
  totp_secret text,              -- encrypted with APP_SECRET
  totp_enabled boolean not null default false,
  totp_last_step bigint not null default 0,
  recovery_codes text[] not null default '{}', -- hashes
  is_platform_admin boolean not null default false,
  disabled boolean not null default false,
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check (email is not null or phone is not null)
);
create unique index users_email on users(email) where email is not null;
create unique index users_phone on users(phone) where phone is not null;

create table gyms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  name text not null check (length(name) between 1 and 80),
  area text not null default '',
  city text not null default '',
  timezone text not null default 'Asia/Karachi',
  owner_phone text,
  raast_id text not null default '',
  account_title text not null default '',
  default_lang text not null default 'roman' check (default_lang in ('en','roman','ur')),
  grace_days int not null default 3 check (grace_days between 0 and 30),
  remind_days_before int not null default 3 check (remind_days_before between 0 and 15),
  remind_on_day boolean not null default true,
  remind_days_after int not null default 2 check (remind_days_after between 0 and 30),
  remind_time time not null default '10:00',
  auto_reminders boolean not null default true,
  wa_mode text not null default 'click' check (wa_mode in ('click','shared','own')),
  daily_summary boolean not null default true,
  daily_summary_time time not null default '22:00',
  qr_token text not null default replace(gen_random_uuid()::text, '-', ''),
  suspended boolean not null default false,
  created_at timestamptz not null default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references users(id) on delete cascade,
  gym_id uuid references gyms(id) on delete set null,
  mfa_pending boolean not null default false,
  ip text, user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user on sessions(user_id);

create table auth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('reset','invite')),
  token_hash text not null unique,
  staff_id uuid,                 -- the place in a gym an invitation is for
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create table rate_limits (
  key text primary key,
  count int not null,
  resets_at timestamptz not null
);

create table staff (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  user_id uuid not null references users(id),
  role text not null check (role in ('owner','manager','receptionist','trainer')),
  name text not null,
  phone text,
  email text,
  active boolean not null default true,
  joined_at timestamptz,         -- null until the person accepts the invitation
  created_at timestamptz not null default now(),
  unique (gym_id, user_id),
  unique (id, gym_id)
);
create index staff_user on staff(user_id);

create table support_access (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  admin_user_id uuid not null references users(id),
  admin_name text not null,
  reason text not null check (length(reason) >= 5),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz
);
alter table auth_tokens add foreign key (staff_id) references staff(id) on delete cascade;

create index support_access_gym on support_access(gym_id, started_at desc);

-- Role of the signed-in person in the gym the request is for. 'support' is read-only.
create function my_role() returns text language sql stable security definer set search_path = gymdost, pg_temp as $$
  select coalesce(
    (select role from staff where gym_id = app_gym_id() and user_id = app_user_id() and active),
    (select 'support' from support_access s join users u on u.id = s.admin_user_id and u.is_platform_admin and not u.disabled
      where s.gym_id = app_gym_id() and s.admin_user_id = app_user_id() and s.ended_at is null and s.expires_at > now() limit 1))
$$;
create function my_staff_id() returns uuid language sql stable security definer set search_path = gymdost, pg_temp as $$
  select id from staff where gym_id = app_gym_id() and user_id = app_user_id() and active
$$;

create table counters (
  gym_id uuid not null references gyms(id) on delete cascade,
  kind text not null,
  value int not null,
  primary key (gym_id, kind)
);
create function next_number(p_gym uuid, p_kind text, p_by int default 1) returns int
language plpgsql security definer set search_path = gymdost, pg_temp as $$
declare v int;
begin
  if app_user_id() is not null and (p_gym is distinct from app_gym_id() or my_role() is null) then
    raise exception 'wrong gym' using errcode = '42501';
  end if;
  if p_by < 1 or p_by > 20000 then raise exception 'bad step'; end if;
  insert into counters as c values (p_gym, p_kind, case p_kind when 'member' then 1000 else 0 end + p_by)
  on conflict (gym_id, kind) do update set value = c.value + p_by returning value into v;
  return v; -- last number of the block
end $$;

-- ---------- plans and members ----------
create table plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  price int not null check (price between 0 and 10000000),
  months int not null default 1 check (months between 1 and 36),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (id, gym_id)
);
create unique index plans_name on plans(gym_id, lower(name)) where active;

create table members (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  code int not null,                       -- number on the door device
  name text not null check (length(name) between 1 and 120),
  phone text check (phone ~ '^\+[0-9]{8,15}$'),
  gender text check (gender in ('M','F')),
  plan_id uuid not null,
  custom_price int check (custom_price between 0 and 10000000),
  trainer_id uuid,
  join_date date not null,
  due_date date not null,                  -- the day the next fee is due
  anchor_day int not null check (anchor_day between 1 and 31), -- keeps "the 31st" from drifting
  credit int not null default 0,           -- part payments waiting to make a full fee (negative = owes)
  frozen_from date,
  frozen_until date,                       -- last frozen day
  override_until timestamptz,              -- door opened by hand until
  opt_in boolean not null default false,
  opt_in_at timestamptz,
  lang text not null default 'roman' check (lang in ('en','roman','ur')),
  notes text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gym_id, code),
  unique (id, gym_id),
  foreign key (plan_id, gym_id) references plans(id, gym_id),
  foreign key (trainer_id, gym_id) references staff(id, gym_id),
  check ((frozen_from is null) = (frozen_until is null))
);
create index members_due on members(gym_id, due_date);
create index members_phone on members(gym_id, phone);

create table membership_events (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  member_id uuid not null,
  kind text not null check (kind in ('joined','freeze','unfreeze','extend','override','plan','archive','restore','import')),
  days int,
  detail text not null default '',
  actor text not null,
  at timestamptz not null default now(),
  foreign key (member_id, gym_id) references members(id, gym_id) on delete cascade
);
create index membership_events_member on membership_events(member_id, at desc);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  member_id uuid not null,
  kind text not null check (kind in ('freeze','extend','override','accept_short')),
  payload jsonb not null default '{}',
  reason text not null default '',
  requested_by uuid not null references users(id),
  requested_name text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid references users(id),
  decided_name text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (member_id, gym_id) references members(id, gym_id) on delete cascade
);
create index approvals_open on approvals(gym_id, status, created_at desc);

-- ---------- files, payments ----------
create table files (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  storage_key text not null unique,
  mime text not null,
  size int not null,
  sha256 text not null,
  kind text not null,
  created_at timestamptz not null default now(),
  unique (id, gym_id)
);
create index files_sha on files(gym_id, sha256);

create table payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  receipt_no int not null,
  member_id uuid not null,
  plan_name text not null,
  price int not null,                      -- fee at the time
  amount int not null check (amount > 0),
  discount int not null default 0 check (discount >= 0),
  method text not null check (method in ('cash','raast','wallet','bank','card')),
  ref text,
  ref_norm text,                           -- transaction ID in capitals, letters and digits only
  paid_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  recorded_by uuid references users(id),
  recorded_name text not null,
  source text not null check (source in ('desk','inbox','import')),
  cycles int not null check (cycles >= 0),
  prev_due date not null,
  prev_anchor int not null,
  period_from date not null,
  period_to date not null,
  credit_before int not null,
  credit_after int not null,
  status text not null default 'confirmed' check (status in ('confirmed','reversed')),
  reverse_reason text,
  reversed_by uuid references users(id),
  reversed_name text,
  reversed_at timestamptz,
  unique (gym_id, receipt_no),
  unique (id, gym_id),
  foreign key (member_id, gym_id) references members(id, gym_id)
);
create unique index payments_ref on payments(gym_id, ref_norm) where ref_norm is not null and status = 'confirmed';
create index payments_time on payments(gym_id, paid_at desc);
create index payments_member on payments(member_id, paid_at desc);

-- Money is never edited or deleted, only reversed once.
create function payments_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'payments cannot be deleted' using errcode = '42501'; end if;
  if old.status = 'reversed' then raise exception 'payment already reversed' using errcode = '42501'; end if;
  if (to_jsonb(new) - array['status','reverse_reason','reversed_by','reversed_name','reversed_at'])
     is distinct from (to_jsonb(old) - array['status','reverse_reason','reversed_by','reversed_name','reversed_at'])
     or new.status <> 'reversed' or coalesce(new.reverse_reason,'') = '' then
    raise exception 'payments can only be reversed, with a reason' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger payments_guard before update or delete on payments for each row execute function payments_guard();

create table inbox_items (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  file_id uuid,
  via text not null check (via in ('whatsapp','link','desk')),
  from_phone text, from_name text not null default '', note text not null default '',
  received_at timestamptz not null default now(),
  read_status text not null default 'waiting' check (read_status in ('waiting','reading','done','failed')),
  read_attempts int not null default 0,
  read_by text,                            -- which reader produced the values
  kind text, amount int, paid_on timestamptz, txn_id text, txn_norm text, sender_name text, to_account text,
  confidence real,
  member_id uuid, match_reason text,
  flags text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  payment_id uuid,
  reject_reason text, resolved_by uuid references users(id), resolved_name text, resolved_at timestamptz,
  unique (id, gym_id),
  foreign key (file_id, gym_id) references files(id, gym_id),
  foreign key (member_id, gym_id) references members(id, gym_id),
  foreign key (payment_id, gym_id) references payments(id, gym_id)
);
create index inbox_open on inbox_items(gym_id, status, received_at desc);
create index inbox_txn on inbox_items(gym_id, txn_norm);

-- ---------- WhatsApp ----------
-- For now staff send each message from the gym's own phone (channel 'click', status 'todo' then 'opened').
-- 'shared' and 'own' are reserved for a provider account later.
create table templates (
  gym_id uuid not null references gyms(id) on delete cascade,
  key text not null, lang text not null check (lang in ('en','roman','ur')),
  body text not null check (length(body) between 5 and 1000),
  updated_at timestamptz not null default now(),
  primary key (gym_id, key, lang)
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  member_id uuid,
  direction text not null default 'out' check (direction in ('out','in')),
  template text,
  lang text,
  vars jsonb not null default '{}',
  phone text not null,
  body text not null default '',
  channel text not null check (channel in ('click','shared','own')),
  provider text, provider_id text,
  status text not null check (status in ('todo','opened','queued','sending','sent','delivered','read','failed','skipped','received')),
  error text,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  dedupe_key text,
  cost_pkr numeric(8,2) not null default 0,
  automatic boolean not null default false,
  created_by text not null default 'GymDost',
  created_at timestamptz not null default now(),
  sent_at timestamptz, delivered_at timestamptz, read_at timestamptz,
  foreign key (member_id, gym_id) references members(id, gym_id) on delete cascade
);
create unique index messages_dedupe on messages(gym_id, dedupe_key) where dedupe_key is not null;
create unique index messages_provider on messages(provider, provider_id) where provider_id is not null;
create index messages_queue on messages(next_attempt_at) where status in ('queued','sending');
create index messages_gym on messages(gym_id, created_at desc);
create index messages_member on messages(member_id, created_at desc);

-- ---------- door ----------
create table devices (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  name text not null,
  model text not null default '',
  serial text not null unique check (serial ~ '^[A-Za-z0-9_-]{4,40}$'),
  pause_method text not null default 'group' check (pause_method in ('group','authorize','delete')),
  active boolean not null default true,
  firmware text not null default '',
  last_seen_at timestamptz,
  last_ip text,
  created_at timestamptz not null default now(),
  unique (id, gym_id)
);
create table device_members (               -- what we believe is on the machine
  device_id uuid not null, gym_id uuid not null, member_id uuid not null,
  state text not null default 'unknown' check (state in ('unknown','enabled','paused','removed')),
  synced_name text,
  updated_at timestamptz not null default now(),
  primary key (device_id, member_id),
  foreign key (device_id, gym_id) references devices(id, gym_id) on delete cascade,
  foreign key (member_id, gym_id) references members(id, gym_id) on delete cascade
);
create table device_commands (
  id bigint generated always as identity primary key,
  gym_id uuid not null, device_id uuid not null, member_id uuid,
  command text not null,
  target_state text,
  status text not null default 'queued' check (status in ('queued','sent','done','failed','dropped')),
  attempts int not null default 0,
  return_code int,
  created_at timestamptz not null default now(), sent_at timestamptz, done_at timestamptz,
  foreign key (device_id, gym_id) references devices(id, gym_id) on delete cascade,
  foreign key (member_id, gym_id) references members(id, gym_id) on delete cascade
);
create index device_commands_open on device_commands(device_id, id) where status in ('queued','sent');
create table checkins (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  member_id uuid, device_id uuid, code text,
  at timestamptz not null,
  method text not null check (method in ('fingerprint','face','card','pin','qr','desk')),
  result text not null check (result in ('allowed','blocked','unknown')),
  reason text,
  created_at timestamptz not null default now(),
  foreign key (member_id, gym_id) references members(id, gym_id) on delete cascade,
  foreign key (device_id, gym_id) references devices(id, gym_id) on delete set null (device_id)
);
create unique index checkins_device on checkins(device_id, code, at) where device_id is not null;
create index checkins_gym on checkins(gym_id, at desc);
create index checkins_member on checkins(member_id, at desc);

-- ---------- record of who did what ----------
create table audit (
  id bigint generated always as identity primary key,
  gym_id uuid references gyms(id) on delete cascade,
  at timestamptz not null default now(),
  user_id uuid, actor text not null,
  action text not null, detail text not null default '',
  entity text, entity_id text
);
create index audit_gym on audit(gym_id, at desc);
create function append_only() returns trigger language plpgsql as
$$ begin raise exception '% is append-only', tg_table_name using errcode = '42501'; end $$;
create trigger audit_append_only before update on audit for each row execute function append_only();

-- ---------- selling GymDost itself ----------
create table subscriptions (
  gym_id uuid primary key references gyms(id) on delete cascade,
  plan text not null default 'standard' check (plan in ('starter','standard')),
  status text not null default 'trialing' check (status in ('trialing','active','past_due','suspended','cancelled')),
  trial_ends_at timestamptz not null,
  current_period_start date, current_period_end date,
  provider text, provider_ref text,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);
create table invoices (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  number text not null unique,
  plan text not null,
  period_start date not null, period_end date not null,
  active_members int not null, amount int not null check (amount >= 0),
  status text not null default 'open' check (status in ('open','submitted','paid','void')),
  issued_at timestamptz not null default now(), due_date date not null,
  method text, ref text, ref_norm text, submitted_at timestamptz,
  paid_at timestamptz, marked_by text, provider text, provider_ref text,
  unique (gym_id, period_start)
);
create unique index invoices_ref on invoices(ref_norm) where ref_norm is not null and status in ('submitted','paid');
create unique index invoices_provider on invoices(provider, provider_ref) where provider_ref is not null;
create table leads (
  id uuid primary key default gen_random_uuid(),
  name text not null, gym text not null default '', phone text not null, city text not null default '', note text not null default '',
  status text not null default 'new' check (status in ('new','contacted','won','lost')),
  created_at timestamptz not null default now()
);
create table job_runs (
  id bigint generated always as identity primary key,
  job text not null, started_at timestamptz not null default now(), finished_at timestamptz, ok boolean, detail jsonb not null default '{}'
);
create index job_runs_job on job_runs(job, started_at desc);

-- ---------- one definition of status and door access ----------
create view member_state with (security_invoker = true) as
select m.id as member_id, m.gym_id, d.today, s.status,
  case when s.status = 'archived' then false
       when m.override_until > app_now() then true
       when s.status in ('frozen','lapsed') then false
       when s.status = 'overdue' then (m.due_date - d.today) >= -g.grace_days
       else true end as access,
  case when s.status = 'archived' then 'No longer a member'
       when m.override_until > app_now() then 'Opened by staff'
       when s.status = 'frozen' then 'Membership frozen'
       when s.status = 'lapsed' then 'Membership lapsed'
       when s.status = 'overdue' and (m.due_date - d.today) < -g.grace_days then 'Fee overdue beyond grace period'
       else null end as access_reason,
  coalesce(m.custom_price, p.price) as price
from members m
join gyms g on g.id = m.gym_id
join plans p on p.id = m.plan_id
cross join lateral (select (app_now() at time zone g.timezone)::date as today) d
cross join lateral (select case
  when m.archived_at is not null then 'archived'
  when m.frozen_until >= d.today and m.frozen_from <= d.today then 'frozen'
  when m.due_date - d.today < -30 then 'lapsed'
  when m.due_date - d.today < 0 then 'overdue'
  when m.due_date = d.today then 'due_today'
  when m.due_date - d.today <= 7 then 'due_soon'
  else 'active' end as status) s;

-- A receptionist can't move due dates, freeze or open the door except through a payment
-- or an approved request.
create function members_guard() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.gym_id <> old.gym_id or new.code <> old.code then raise exception 'gym and number are fixed' using errcode = '42501'; end if;
  if current_user = 'gymdost_app' and my_role() = 'receptionist' and coalesce(current_setting('app.via', true), '') <> 'payment'
     and (new.due_date, new.anchor_day, new.credit, new.frozen_from, new.frozen_until, new.override_until, new.custom_price, new.archived_at)
         is distinct from (old.due_date, old.anchor_day, old.credit, old.frozen_from, old.frozen_until, old.override_until, old.custom_price, old.archived_at) then
    raise exception 'needs the owner or manager' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger members_guard before update on members for each row execute function members_guard();

-- Only the owner may change where members send money; staff rows of owners can't be demoted to zero owners.
create function staff_guard() returns trigger language plpgsql security definer set search_path = gymdost, pg_temp as $$
begin
  if old.role = 'owner' and old.active and (new.role <> 'owner' or not new.active)
     and not exists (select 1 from staff where gym_id = old.gym_id and role = 'owner' and active and id <> old.id) then
    raise exception 'a gym needs at least one owner' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger staff_guard before update on staff for each row execute function staff_guard();

-- ---------- row-level security ----------
do $$
declare
  t text; r record;
  o text[] := array['owner']; om text[] := array['owner','manager'];
  omr text[] := array['owner','manager','receptionist'];
begin
  -- every table: locked by default
  for t in select tablename from pg_tables where schemaname = 'gymdost' loop
    execute format('alter table gymdost.%I enable row level security', t);
  end loop;
  for r in select * from (values
    -- table, read, insert, update, delete
    ('staff',             omr || array['trainer','support'], o, o, null::text[]),
    ('plans',             omr || array['trainer','support'], om, om, null),
    ('membership_events', omr || array['support'], omr, null, null),
    ('approvals',         omr || array['support'], omr, om, null),
    ('files',             omr || array['support'], omr, null, null),
    ('payments',          omr || array['support'], omr, o, null),
    ('inbox_items',       omr || array['support'], omr, omr, null),
    ('templates',         omr || array['support'], o, o, o),
    ('messages',          omr || array['support'], omr, omr, null),
    ('devices',           omr || array['support'], om, om, null),
    ('device_members',    omr || array['support'], null, null, null),
    ('device_commands',   om || array['support'], om, null, null),
    ('support_access',    o, null, null, null),
    ('audit',             om || array['support'], omr || array['trainer'], null, null),
    ('subscriptions',     omr || array['trainer','support'], null, null, null),
    ('invoices',          o || array['support'], null, null, null)
  ) v(tbl, rd, ins, upd, del) loop
    execute format('create policy rd on gymdost.%I for select to gymdost_app using (gym_id = (select gymdost.app_gym_id()) and (select gymdost.my_role()) = any(%L))', r.tbl, r.rd);
    execute format('grant select on gymdost.%I to gymdost_app', r.tbl);
    if r.ins is not null then
      execute format('create policy ins on gymdost.%I for insert to gymdost_app with check (gym_id = (select gymdost.app_gym_id()) and (select gymdost.my_role()) = any(%L))', r.tbl, r.ins);
      execute format('grant insert on gymdost.%I to gymdost_app', r.tbl);
    end if;
    if r.upd is not null then
      execute format('create policy upd on gymdost.%I for update to gymdost_app using (gym_id = (select gymdost.app_gym_id()) and (select gymdost.my_role()) = any(%L)) with check (gym_id = (select gymdost.app_gym_id()))', r.tbl, r.upd);
      execute format('grant update on gymdost.%I to gymdost_app', r.tbl);
    end if;
    if r.del is not null then
      execute format('create policy del on gymdost.%I for delete to gymdost_app using (gym_id = (select gymdost.app_gym_id()) and (select gymdost.my_role()) = any(%L))', r.tbl, r.del);
      execute format('grant delete on gymdost.%I to gymdost_app', r.tbl);
    end if;
  end loop;
end $$;

-- gyms: everyone in the gym reads it, only the owner changes it (Raast ID included)
create policy rd on gyms for select to gymdost_app using (id = (select app_gym_id()) and (select my_role()) is not null);
create policy upd on gyms for update to gymdost_app using (id = (select app_gym_id()) and (select my_role()) = 'owner') with check (id = (select app_gym_id()));
grant select on gyms to gymdost_app;
grant update (name, area, city, owner_phone, raast_id, account_title, default_lang, grace_days, remind_days_before, remind_on_day,
  remind_days_after, remind_time, auto_reminders, wa_mode, daily_summary, daily_summary_time, qr_token) on gyms to gymdost_app;

-- members: trainers see only their own clients
create policy rd on members for select to gymdost_app using (gym_id = (select app_gym_id()) and (
  (select my_role()) in ('owner','manager','receptionist','support')
  or ((select my_role()) = 'trainer' and trainer_id = (select my_staff_id()))));
create policy ins on members for insert to gymdost_app with check (gym_id = (select app_gym_id()) and (select my_role()) in ('owner','manager','receptionist'));
create policy upd on members for update to gymdost_app using (gym_id = (select app_gym_id()) and (select my_role()) in ('owner','manager','receptionist'))
  with check (gym_id = (select app_gym_id()));
grant select, insert, update on members to gymdost_app;

create policy rd on checkins for select to gymdost_app using (gym_id = (select app_gym_id()) and (
  (select my_role()) in ('owner','manager','receptionist','support')
  or ((select my_role()) = 'trainer' and exists (select 1 from members m where m.id = member_id and m.trainer_id = (select my_staff_id())))));
create policy ins on checkins for insert to gymdost_app with check (gym_id = (select app_gym_id()) and (select my_role()) in ('owner','manager','receptionist'));
grant select, insert on checkins to gymdost_app;

grant select on member_state to gymdost_app;
revoke all on all functions in schema gymdost from public;
grant execute on function app_now(), app_user_id(), app_gym_id(), my_role(), my_staff_id(), next_number(uuid, text, int) to gymdost_app;
