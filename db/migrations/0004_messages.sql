-- Messages staff send with one tap from the gym's own phone.
set local search_path = gymdost, pg_temp;

-- One gym with a misspelt time zone would otherwise stop the reminders of every gym.
alter table gyms add constraint gyms_timezone check ((timestamptz '2026-01-01 00:00Z' at time zone timezone) is not null);

alter table messages
  add column about_date date,          -- the due date a reminder is for, or the day a summary covers
  add column payment_id uuid,          -- the payment a receipt is for
  add column claimed_by uuid,          -- the sign-in (sessions.id) that has this message on screen
  add column claimed_name text,
  add column claimed_until timestamptz,
  add column acted_name text,          -- who opened, skipped or marked it; empty when GymDost dropped it
  add column acted_at timestamptz,
  add foreign key (payment_id, gym_id) references payments(id, gym_id),
  -- A message without a member is the owner's evening summary. Everything else belongs to a member.
  add constraint messages_member check (member_id is not null or template = 'summary' or direction = 'in');

-- A member has at most one unsent reminder. A newer one replaces it.
create unique index messages_open_reminder on messages(member_id) where status = 'todo' and template in ('before','today','overdue');
create index messages_todo on messages(gym_id) where status = 'todo';

-- The evening summary holds the day's takings, so only the owner sees or changes it.
drop policy rd on messages;
create policy rd on messages for select to gymdost_app using (gym_id = (select app_gym_id())
  and (select my_role()) in ('owner','manager','receptionist','support')
  and (template is distinct from 'summary' or (select my_role()) = 'owner'));
drop policy upd on messages;
create policy upd on messages for update to gymdost_app using (gym_id = (select app_gym_id())
  and (select my_role()) in ('owner','manager','receptionist')
  and (template is distinct from 'summary' or (select my_role()) = 'owner'))
  with check (gym_id = (select app_gym_id()));
