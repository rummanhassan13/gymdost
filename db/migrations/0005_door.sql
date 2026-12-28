-- Door devices: pairing, what a machine last told us, retries, and scans stored once.
set local search_path = gymdost, pg_temp;

alter table devices
  add column door_key text not null default lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))::bit(48)::bigint % 10000000000)::text, 10, '0')
    check (door_key ~ '^[0-9]{10}$'),            -- digits, because it is typed on the machine's keypad
  add column key_required boolean not null default true,
  add column paired_at timestamptz,               -- until then the machine gets no names and no commands
  add column removed_at timestamptz,
  add column pause_group int not null default 2 check (pause_group between 2 and 99),
  add column kind text not null default 'attendance' check (kind in ('attendance','access')),
  add column registry_code text,
  add column push_version text not null default '',
  add column user_count int, add column finger_count int, add column face_count int,
  add column attlog_stamp text not null default '0',
  add column operlog_stamp text not null default '0',
  add column previous_ip text,
  add column ip_changed_at timestamptz,
  add column locked_ip text,                      -- when set, calls from any other address are refused
  add column alert text,                          -- something the owner should look at
  add column alert_at timestamptz,
  add column alert_kind text check (alert_kind in ('identity','other')), -- 'identity': somebody else may be calling as this machine
  add column last_scan_at timestamptz,
  add column checked_reset_at timestamptz;

alter table device_members
  add column fails int not null default 0,
  add column retry_at timestamptz,
  add column last_code int;

alter table device_commands add column batch uuid;
create index device_commands_batch on device_commands(batch);
create index device_commands_member on device_commands(device_id, member_id, id desc);

-- The time exactly as the machine wrote it. A machine sends the same scan again until it hears "OK".
alter table checkins add column device_time text;
create unique index checkins_device_time on checkins(device_id, code, device_time) where device_time is not null;

-- Door access at an earlier moment, from the one definition in member_state: used for scans that
-- arrive late. It moves app.now for one query and puts it back.
create function access_at(p_member uuid, p_at timestamptz) returns table (access boolean, access_reason text)
language plpgsql volatile set search_path = gymdost, pg_temp as $$
declare before text := coalesce(current_setting('app.now', true), '');
begin
  perform set_config('app.now', p_at::text, true);
  return query select s.access, s.access_reason from member_state s where s.member_id = p_member;
  perform set_config('app.now', before, true);
end $$;
revoke all on function access_at(uuid, timestamptz) from public;

-- What the machine had been told when somebody scanned: true means it had no pause for a person who
-- should have been stopped, so the door may have opened.
alter table checkins add column let_in boolean;
-- The change that keeps failing. A different change (they paid) doesn't wait for its retry time.
alter table device_members add column fail_want text;
alter table device_commands add column member_name text;

-- Forget what we believe is on a machine, so everyone is sent again. Staff can't write device_members
-- themselves; owners and managers may ask for this for their own gym's machine.
create function forget_device(p_device uuid) returns void
language plpgsql security definer set search_path = gymdost, pg_temp as $$
begin
  if app_user_id() is not null and (coalesce(my_role(), '') not in ('owner','manager')
     or not exists (select 1 from devices where id = p_device and gym_id = app_gym_id())) then
    raise exception 'not your machine' using errcode = '42501';
  end if;
  update device_commands set status = 'dropped' where device_id = p_device and status in ('queued','sent');
  update device_members set state = 'unknown', fails = 0, retry_at = null, fail_want = null, last_code = null, updated_at = app_now() where device_id = p_device;
end $$;
revoke all on function forget_device(uuid) from public;
grant execute on function forget_device(uuid) to gymdost_app;
