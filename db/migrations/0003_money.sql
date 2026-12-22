-- Money: retry-safe payments, renewals with nothing to pay, spreadsheet imports that can be undone.
set local search_path = gymdost, pg_temp;

-- A form sends the same key each time it is retried, so a double tap or a lost reply records once.
alter table payments add column idem_key text check (length(idem_key) between 8 and 80);
create unique index payments_idem on payments(gym_id, idem_key) where idem_key is not null;

-- Free plans, and members whose credit already covers the fee, renew with a receipt for PKR 0.
alter table payments drop constraint payments_amount_check;
alter table payments add constraint payments_amount_check check (amount > 0 or (amount = 0 and cycles > 0));

-- What the due date was when a payment was reversed, so a second reversal can still work out the right date.
alter table payments add column reversal jsonb;
create or replace function payments_guard() returns trigger language plpgsql as $$
declare may text[] := array['status','reverse_reason','reversed_by','reversed_name','reversed_at','reversal'];
begin
  if tg_op = 'DELETE' then raise exception 'payments cannot be deleted' using errcode = '42501'; end if;
  if old.status = 'reversed' then raise exception 'payment already reversed' using errcode = '42501'; end if;
  if (to_jsonb(new) - may) is distinct from (to_jsonb(old) - may) or new.status <> 'reversed' or coalesce(new.reverse_reason,'') = '' then
    raise exception 'payments can only be reversed, with a reason' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------- imports ----------
create table imports (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references gyms(id) on delete cascade,
  file_name text not null default '',
  members int not null check (members between 1 and 5000),
  plan_ids uuid[] not null default '{}',   -- plans this import created
  own_codes boolean not null default false, -- the sheet gave their numbers on the door machine
  created_by uuid references users(id),
  created_name text not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_name text,
  unique (id, gym_id)
);
create index imports_gym on imports(gym_id, created_at desc);
alter table members add column import_id uuid;
alter table members add foreign key (import_id, gym_id) references imports(id, gym_id);
create index members_import on members(import_id) where import_id is not null;

alter table imports enable row level security;
create policy rd on imports for select to gymdost_app using (gym_id = (select app_gym_id()) and (select my_role()) = any('{owner,manager,support}'));
create policy ins on imports for insert to gymdost_app with check (gym_id = (select app_gym_id()) and (select my_role()) = any('{owner,manager}'));
grant select, insert on imports to gymdost_app;

-- Members brought in with their existing door numbers: later numbers must start above them.
create function reserve_number(p_gym uuid, p_kind text, p_min int) returns void
language plpgsql security definer set search_path = gymdost, pg_temp as $$
begin
  if app_user_id() is not null and (p_gym is distinct from app_gym_id() or coalesce(my_role(), '') not in ('owner','manager')) then
    raise exception 'wrong gym' using errcode = '42501';
  end if;
  insert into counters as c values (p_gym, p_kind, p_min) on conflict (gym_id, kind) do update set value = greatest(c.value, p_min);
end $$;

-- Takes the last import back out. The only way members are ever deleted, so every condition is checked here,
-- with the members locked. Answers 'ok', 'archived' or why it can't be done; p_check only looks.
create function undo_import(p_import uuid, p_check boolean, p_actor text) returns text
language plpgsql security definer set search_path = gymdost, pg_temp as $$
declare i imports; ids uuid[]; on_door boolean;
begin
  if coalesce(my_role(), '') not in ('owner','manager') and not (p_check and my_role() = 'support') then
    raise exception 'needs the owner or manager' using errcode = '42501';
  end if;
  if p_check then select * into i from imports where id = p_import and gym_id = app_gym_id();
  else select * into i from imports where id = p_import and gym_id = app_gym_id() for update; end if;
  if i.id is null then return 'not_found'; end if;
  if i.undone_at is not null then return 'undone'; end if;
  if exists (select 1 from imports where gym_id = i.gym_id and undone_at is null and created_at > i.created_at) then return 'not_last'; end if;
  if i.created_at < app_now() - interval '24 hours' then return 'too_old'; end if;
  if not p_check then perform 1 from members where import_id = i.id order by id for update; end if;
  select array_agg(id) into ids from members where import_id = i.id;
  if exists (select 1 from payments where member_id = any(ids)) then return 'paid'; end if;
  if exists (select 1 from checkins where member_id = any(ids)) then return 'visited'; end if;
  if exists (select 1 from inbox_items where member_id = any(ids)) then return 'screenshot'; end if;
  on_door := exists (select 1 from device_members where member_id = any(ids) and state <> 'removed');
  -- They were enrolled on the machine before GymDost. Taking them out here would wipe their fingerprints there.
  if on_door and i.own_codes then return 'on_door'; end if;
  if p_check then return case when on_door then 'archived' else 'ok' end; end if;
  update imports set undone_at = app_now(), undone_name = p_actor where id = i.id;
  -- Already sent to a door machine: they must stay on record as "left", or nothing would tell the machine to forget them.
  if on_door then
    update members set archived_at = app_now() where import_id = i.id and archived_at is null;
    insert into membership_events (gym_id, member_id, kind, detail, actor, at) select gym_id, id, 'archive', 'Import undone', p_actor, app_now() from members where import_id = i.id;
    return 'archived';
  end if;
  delete from members where import_id = i.id;
  delete from plans p where p.id = any(i.plan_ids) and p.gym_id = i.gym_id and not exists (select 1 from members m where m.plan_id = p.id);
  return 'ok';
end $$;
revoke all on function reserve_number(uuid, text, int), undo_import(uuid, boolean, text) from public;
grant execute on function reserve_number(uuid, text, int), undo_import(uuid, boolean, text) to gymdost_app;
