
alter table public.tv_trades add column if not exists exit_price numeric; -- Bounce Schedule: exit price of a trade closed at the session end 02:45 PKT
