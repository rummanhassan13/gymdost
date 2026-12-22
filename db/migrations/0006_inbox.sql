-- Payment screenshots: what the reader needs to retry, and what it found beyond the core columns.
-- inbox_items.kind holds how the money was sent: 'raast', 'wallet' or 'bank'.
set local search_path = gymdost, pg_temp;

alter table inbox_items
  add column read_started_at timestamptz,
  add column next_read_at timestamptz not null default now(),
  add column read_error text,
  add column sender_phone text,
  add column receipt_failed boolean not null default false, -- the receipt itself says the payment failed or is pending
  add column edited boolean not null default false;         -- someone typed or corrected the values

create index inbox_queue on inbox_items(next_read_at) where status = 'pending' and read_status in ('waiting','reading');
create index inbox_file on inbox_items(gym_id, file_id);
create index inbox_member on inbox_items(member_id, received_at desc);
create index inbox_done on inbox_items(gym_id, resolved_at desc) where status <> 'pending';

-- "Was this transaction ID used before?", also for reversed payments
create index payments_ref_any on payments(gym_id, ref_norm) where ref_norm is not null;
