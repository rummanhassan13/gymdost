-- Pre-launch check. A receptionist could move someone to a cheaper plan, record the smaller fee and move them back, and the
-- owner saw a paid member. The rule for free plans (0008) now covers every cheaper plan. Same rule as cheaperPlan in src/lib/members.ts.
set local search_path = gymdost, pg_temp;

create function members_cheaper_plan() returns trigger language plpgsql as $$
begin
  if current_user = 'gymdost_app' and my_role() = 'receptionist' and exists (
       select 1 from plans a join plans b on b.id = old.plan_id and b.gym_id = old.gym_id
       where a.id = new.plan_id and a.gym_id = new.gym_id and a.price < b.price and a.price::bigint * b.months < b.price::bigint * a.months) then
    raise exception 'needs the owner or manager' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger members_cheaper_plan_change before update of plan_id on members for each row when (new.plan_id <> old.plan_id) execute function members_cheaper_plan();
revoke all on function members_cheaper_plan() from public;
