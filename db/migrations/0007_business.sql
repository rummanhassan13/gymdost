-- Business: billing the gyms, the platform admin area and what happens to the door when a gym's plan stops.
set local search_path = gymdost, pg_temp;

-- ---------- billing ----------
alter table subscriptions
  add column anchor_day int check (anchor_day between 1 and 31),            -- keeps "the 31st" from drifting
  add column next_plan text check (next_plan in ('starter','standard')),    -- takes effect with the next invoice
  add column cancel_reason text not null default '' check (length(cancel_reason) <= 500);
alter table invoices
  add column note text not null default '',
  add column submitted_name text,
  add column sent_back_reason text not null default '',
  add column test_money boolean not null default false;
-- A cancelled (void) invoice doesn't block a new one for the same start date.
alter table invoices drop constraint invoices_gym_id_period_start_key;
create unique index invoices_period on invoices(gym_id, period_start) where status <> 'void';
create index invoices_waiting on invoices(submitted_at) where status = 'submitted';
create sequence invoice_number;

-- Every message from an online payment company, once. The key is what makes repeats harmless.
create table billing_events (
  provider text not null, event_id text not null,
  gym_id uuid references gyms(id) on delete set null,
  invoice_id uuid references invoices(id) on delete set null,
  kind text not null, amount int, payment_ref text,
  outcome text not null check (outcome in ('paid','ignored','no_invoice','wrong_amount','already_paid','void')),
  received_at timestamptz not null default now(),
  resolved_at timestamptz, resolved_by text,
  primary key (provider, event_id)
);
alter table billing_events enable row level security; -- no policies: only the server's own role reads it

-- ---------- platform admin ----------
create table admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_user_id uuid, admin_name text not null, -- no foreign key: the record outlives the account
  gym_id uuid references gyms(id) on delete set null, gym_name text,
  action text not null, detail text not null default ''
);
create index admin_log_at on admin_log(at desc);
create index admin_log_gym on admin_log(gym_id, at desc);
alter table admin_log enable row level security;
create function admin_log_guard() returns trigger language plpgsql as $$
begin
  -- Deleting a gym clears the pointer to it; nothing else may change.
  if tg_op = 'UPDATE' and new.gym_id is null and (to_jsonb(new) - 'gym_id') = (to_jsonb(old) - 'gym_id') then return new; end if;
  raise exception 'admin_log is append-only' using errcode = '42501';
end $$;
create trigger admin_log_guard before update or delete on admin_log for each row execute function admin_log_guard();

-- ---------- the door when a gym's plan stops ----------
-- Staff can't record fees while the plan is stopped, so due dates would pass and paying members would be
-- locked out because the owner owes GymDost. From the day the plan stops the door therefore judges everyone
-- by that day, and keeps doing so for 7 days after the gym is back, while the desk enters what was paid.
alter table gyms
  add column suspended_reason text not null default '',
  add column door_hold_from date,
  add column door_hold_until date;          -- null while the plan is stopped

create function set_door_hold(p_gym uuid) returns void language plpgsql set search_path = gymdost, pg_temp as $$
declare g gyms; v_locked boolean; v_today date;
begin
  select * into g from gyms where id = p_gym for update;
  if not found then return; end if;
  v_locked := g.suspended or exists (select 1 from subscriptions where gym_id = p_gym and status in ('suspended','cancelled'));
  v_today := (app_now() at time zone g.timezone)::date;
  if v_locked and (g.door_hold_from is null or g.door_hold_until is not null) then
    update gyms set door_hold_from = case when g.door_hold_until >= v_today then g.door_hold_from else v_today end, door_hold_until = null where id = p_gym;
  elsif not v_locked and g.door_hold_from is not null and g.door_hold_until is null then
    update gyms set door_hold_until = v_today + 7 where id = p_gym;
  end if;
end $$;
create function door_hold_changed() returns trigger language plpgsql set search_path = gymdost, pg_temp as $$
begin
  perform set_door_hold(case tg_table_name when 'gyms' then (to_jsonb(new)->>'id')::uuid else (to_jsonb(new)->>'gym_id')::uuid end);
  return null;
end $$;
create trigger door_hold_gym after update of suspended on gyms for each row when (old.suspended <> new.suspended) execute function door_hold_changed();
create trigger door_hold_sub after update of status on subscriptions for each row when (old.status <> new.status) execute function door_hold_changed();
revoke all on function set_door_hold(uuid), door_hold_changed(), admin_log_guard() from public;

-- Same columns and the same rules as in 0001; only the day used for the door can now stand still.
create or replace view member_state with (security_invoker = true) as
select m.id as member_id, m.gym_id, d.today, s.status,
  case when s.status = 'archived' then false
       when m.override_until > app_now() then true
       when s.status = 'frozen' then false
       else (m.due_date - h.door_day) >= -g.grace_days end as access,
  case when s.status = 'archived' then 'No longer a member'
       when m.override_until > app_now() then 'Opened by staff'
       when s.status = 'frozen' then 'Membership frozen'
       when (m.due_date - h.door_day) >= -g.grace_days then null
       when s.status = 'lapsed' then 'Membership lapsed'
       else 'Fee overdue beyond grace period' end as access_reason,
  coalesce(m.custom_price, p.price) as price
from members m
join gyms g on g.id = m.gym_id
join plans p on p.id = m.plan_id
cross join lateral (select (app_now() at time zone g.timezone)::date as today) d
cross join lateral (select case when g.door_hold_from < d.today and (g.door_hold_until is null or g.door_hold_until >= d.today) then g.door_hold_from else d.today end as door_day) h
cross join lateral (select case
  when m.archived_at is not null then 'archived'
  when m.frozen_until >= d.today and m.frozen_from <= d.today then 'frozen'
  when m.due_date - d.today < -30 then 'lapsed'
  when m.due_date - d.today < 0 then 'overdue'
  when m.due_date = d.today then 'due_today'
  when m.due_date - d.today <= 7 then 'due_soon'
  else 'active' end as status) s;
