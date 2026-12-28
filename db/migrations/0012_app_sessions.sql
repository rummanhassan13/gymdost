-- The phone app stays signed in: its sign-ins last a year at most and 60 days unused, against 30 and 14 for a browser.
-- When a sign-in becomes the app's, it gets a new key. The new one waits in next_token_hash until the phone has really used
-- it, so an answer lost on the way signs nobody out. The key it replaces works for two more minutes, for requests already sent.
set local search_path = gymdost, pg_temp;

alter table sessions
  add column is_app boolean not null default false,
  add column next_token_hash text unique,
  add column old_token_hash text unique,
  add column old_token_until timestamptz;
