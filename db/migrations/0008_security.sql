-- Security review. A receptionist can't set a special price or give free days, but could put somebody on a free plan and
-- renew them for nothing. The same limit now holds for plans that cost nothing.
set local search_path = gymdost, pg_temp;

create function members_free_plan() returns trigger language plpgsql as $$
begin
  if current_user = 'gymdost_app' and my_role() = 'receptionist' and exists (select 1 from plans where id = new.plan_id and gym_id = new.gym_id and price = 0) then
    raise exception 'needs the owner or manager' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger members_free_plan_new before insert on members for each row execute function members_free_plan();
create trigger members_free_plan_change before update of plan_id on members for each row when (new.plan_id <> old.plan_id) execute function members_free_plan();
revoke all on function members_free_plan() from public;
