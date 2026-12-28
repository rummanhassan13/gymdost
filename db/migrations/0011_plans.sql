-- Three flat plans by gym size. The plan now follows the number of active members on the day of each invoice, so nobody picks one
-- and `next_plan` is no longer used. New gyms start on the smallest; nothing is billed during the trial.
set local search_path = gymdost, pg_temp;

alter table subscriptions drop constraint subscriptions_plan_check;
alter table subscriptions add constraint subscriptions_plan_check check (plan in ('starter','standard','large'));
alter table subscriptions alter column plan set default 'starter';
update subscriptions set next_plan = null where next_plan is not null;
