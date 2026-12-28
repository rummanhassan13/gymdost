-- The website's form is now "Book a demo": an email address, the size of the gym, and where the visitor came from.
set local search_path = gymdost, pg_temp;

alter table leads
  add column email text not null default '',
  add column members text not null default '' check (members in ('', 'under_100', '100_to_250', '250_to_500', 'over_500')),
  add column source text not null default '';
