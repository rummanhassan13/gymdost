-- People: requests to the owner or manager, and the limits on what a receptionist can enter by hand.
set local search_path = gymdost, pg_temp;

-- ---------- requests ----------
alter table approvals add column decision_note text not null default '' check (length(decision_note) <= 300);
-- The same thing can be asked once at a time for a member, even when two people press at the same moment.
create unique index approvals_one_open on approvals(gym_id, member_id, kind) where status = 'pending';
create index approvals_mine on approvals(gym_id, requested_by, created_at desc);
create index approvals_member on approvals(member_id) where status = 'pending';

-- A receptionist sees their own requests; nobody can file one in someone else's name or already decided.
drop policy rd on approvals;
create policy rd on approvals for select to gymdost_app using (gym_id = (select app_gym_id()) and (
  (select my_role()) in ('owner','manager','support')
  or ((select my_role()) = 'receptionist' and requested_by = (select app_user_id()))));
drop policy ins on approvals;
create policy ins on approvals for insert to gymdost_app with check (gym_id = (select app_gym_id()) and (select my_role()) in ('owner','manager','receptionist')
  and requested_by = (select app_user_id()) and status = 'pending' and decided_by is null);

create function approvals_guard() returns trigger language plpgsql as $$
begin
  if old.status <> 'pending' then raise exception 'request already decided' using errcode = '42501'; end if;
  if (to_jsonb(new) - array['status','decided_by','decided_name','decided_at','decision_note'])
     is distinct from (to_jsonb(old) - array['status','decided_by','decided_name','decided_at','decision_note']) then
    raise exception 'a request can only be decided' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger approvals_guard before update on approvals for each row execute function approvals_guard();

-- ---------- members ----------
-- The renewal day from before a freeze, so ending the freeze at once gives "the 31st" back.
alter table members add column freeze_anchor int check (freeze_anchor between 1 and 31);
create index members_trainer on members(gym_id, trainer_id) where trainer_id is not null;

-- The member list needs, for every member at once: visits in 30 days, the last visit and the last reminder.
create index checkins_visits on checkins(member_id, at desc) include (gym_id) where result = 'allowed';
create index messages_last_reminder on messages(member_id, created_at desc) include (gym_id, template, status, sent_at)
  where template in ('before','today','overdue') and status not in ('skipped','failed');

-- Adding a member is also a way to give free days or a cheaper fee, so the same limits apply there.
create function members_insert_guard() returns trigger language plpgsql as $$
begin
  if current_user = 'gymdost_app' and my_role() = 'receptionist' and (
       new.custom_price is not null or new.credit <> 0 or new.frozen_from is not null or new.override_until is not null or new.archived_at is not null
       or new.due_date > (select (app_now() at time zone g.timezone)::date from gyms g where g.id = new.gym_id)) then
    raise exception 'needs the owner or manager' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger members_insert_guard before insert on members for each row execute function members_insert_guard();
revoke all on function approvals_guard(), members_insert_guard() from public;
