create table if not exists public.trade_results (
  id uuid primary key default gen_random_uuid(), trade_date date not null, bot_name text not null, trades text not null,
  opening numeric not null default 0, closing numeric not null default 0, profit numeric not null default 0,
  loss numeric not null default 0, deposit numeric not null default 0, withdraw numeric not null default 0,
  created_at timestamptz not null default now()
);
alter table public.trade_results enable row level security;
grant select on public.trade_results to anon;
grant select, insert, update, delete on public.trade_results to authenticated;
drop policy if exists "Anyone can view trade results" on public.trade_results;
create policy "Anyone can view trade results" on public.trade_results for select using (true);
drop policy if exists "Signed-in users can add results" on public.trade_results;
create policy "Signed-in users can add results" on public.trade_results for insert to authenticated with check (true);
drop policy if exists "Signed-in users can update results" on public.trade_results;
create policy "Signed-in users can update results" on public.trade_results for update to authenticated using (true) with check (true);
drop policy if exists "Signed-in users can delete results" on public.trade_results;
create policy "Signed-in users can delete results" on public.trade_results for delete to authenticated using (true);

-- ===== Trade History (run this whole block in the Supabase SQL Editor; safe to run again) =====
create table if not exists public.trade_entries (
  id uuid primary key default gen_random_uuid(), trade_date date not null, bot_name text not null,
  timeframe text not null default 'M10', side text not null check (side in ('buy', 'sell')), entry text not null,
  result text not null check (result in ('tp', 'sl', 'be')), pips numeric not null default 0, proof_url text,
  created_at timestamptz not null default now()
);
alter table public.trade_entries add column if not exists session text;
alter table public.trade_entries add column if not exists trend text;
alter table public.trade_entries add column if not exists layers integer;
alter table public.trade_entries add column if not exists active_entry text;
alter table public.trade_entries add column if not exists stop_loss text;
alter table public.trade_entries add column if not exists take_profit text;
alter table public.trade_entries add column if not exists max_move numeric;
alter table public.trade_entries add column if not exists comment text;
alter table public.trade_entries alter column pips drop not null;
alter table public.trade_entries add column if not exists mae text;
alter table public.trade_entries add column if not exists mfe text;
alter table public.trade_entries add column if not exists profit_usd numeric;
alter table public.trade_entries add column if not exists golden_info text;   -- Golden Gate EA: profile | TP1 time | TP1 price | exit time | exit price | exit reason | P/L 1st half | P/L 2nd half | Run: 2nd half at TP2
alter table public.trade_entries alter column trade_date drop not null;
alter table public.trade_entries alter column bot_name drop not null;
alter table public.trade_entries alter column entry drop not null;
alter table public.trade_entries drop constraint if exists trade_entries_session_check;
alter table public.trade_entries add constraint trade_entries_session_check check (session is null or session in ('asian', 'london', 'newyork'));
alter table public.trade_entries enable row level security;
grant select on public.trade_entries to anon;
grant select, insert, update, delete on public.trade_entries to authenticated;
drop policy if exists "Anyone can view trade entries" on public.trade_entries;
drop policy if exists "Signed-in users can add trade entries" on public.trade_entries;
drop policy if exists "Signed-in users can update trade entries" on public.trade_entries;
drop policy if exists "Signed-in users can delete trade entries" on public.trade_entries;
create policy "Anyone can view trade entries" on public.trade_entries for select using (true);
create policy "Signed-in users can add trade entries" on public.trade_entries for insert to authenticated with check (true);
create policy "Signed-in users can update trade entries" on public.trade_entries for update to authenticated using (true) with check (true);
create policy "Signed-in users can delete trade entries" on public.trade_entries for delete to authenticated using (true);

-- Storage bucket for trade proof screenshots (public read, admin upload/delete)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trade-proofs', 'trade-proofs', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
drop policy if exists "Signed-in users can upload trade proofs" on storage.objects;
drop policy if exists "Signed-in users can update trade proofs" on storage.objects;
drop policy if exists "Signed-in users can delete trade proofs" on storage.objects;
create policy "Signed-in users can upload trade proofs" on storage.objects for insert to authenticated with check (bucket_id = 'trade-proofs');
create policy "Signed-in users can update trade proofs" on storage.objects for update to authenticated using (bucket_id = 'trade-proofs') with check (bucket_id = 'trade-proofs');
create policy "Signed-in users can delete trade proofs" on storage.objects for delete to authenticated using (bucket_id = 'trade-proofs');

-- ===== Auto trades from the MT5 EA (run this block in the Supabase SQL Editor; safe to run again) =====
-- ea_key = one row per EA setup; result 'open' = trade still running (shown as "Running")
alter table public.trade_entries add column if not exists ea_key text;
create unique index if not exists trade_entries_ea_key_idx on public.trade_entries (ea_key);
alter table public.trade_entries drop constraint if exists trade_entries_result_check;
alter table public.trade_entries add constraint trade_entries_result_check check (result in ('tp', 'sl', 'be', 'open'));
-- the EA log API (/api/ea-log) writes with the service_role (secret) key: it needs its own table rights
grant select, insert, update on public.trade_entries to service_role;

-- ===== TradingView History tab (run this block in the Supabase SQL Editor; safe to run again) =====
-- One row per TradingView (Pine) trade, filled by /api/tv-sync from the webhook bridge:
-- "history" alerts (last 31 days, sent when the alert starts) and every live "close" alert.
create table if not exists public.tv_trades (
  key text primary key,                 -- symbol|tf|OB id
  symbol text not null, tf text not null, side text not null check (side in ('buy', 'sell')),
  closed_at timestamptz not null,
  result text not null check (result in ('target', 'be', 'worked', 'fail')),
  best_run numeric, runs text, entry text, stop_loss text,
  from_history boolean not null default false,  -- true once the chart history (reference) for this trade arrived
  created_at timestamptz not null default now()
);
create index if not exists tv_trades_closed_idx on public.tv_trades (closed_at desc);
alter table public.tv_trades enable row level security;
grant select on public.tv_trades to anon, authenticated;
grant select, insert, update on public.tv_trades to service_role;
drop policy if exists "Anyone can view TradingView trades" on public.tv_trades;
create policy "Anyone can view TradingView trades" on public.tv_trades for select using (true);
alter table public.tv_trades add column if not exists take_profit text;   -- TP1 / TP2 / ... of the TradingView setup
alter table public.tv_trades add column if not exists tp_hit integer;     -- TPs hit before the trade ended
alter table public.tv_trades add column if not exists filled integer;     -- entries filled (1 = E1 .. 4 = E1-E4)
alter table public.tv_trades add column if not exists max_move numeric;    -- max move in favour from E1 (pips), from the chart
alter table public.tv_trades add column if not exists max_against numeric; -- max move against after the last fill (pips), from the chart
alter table public.tv_trades add column if not exists trend text;          -- 'with' / 'against': H1 EMA 50/200 trend at the first fill, from the chart
alter table public.tv_trades add column if not exists market text;         -- 'bullish' / 'bearish' / 'ranging': H1 ADX(14) + EMA 50/200 at the first fill, from the chart
alter table public.tv_trades add column if not exists adx numeric;          -- H1 ADX(14) at the first fill (below 20 = ranging), from the chart
alter table public.tv_trades add column if not exists after_sl numeric;      -- SL trades: pips price went beyond E4 after the SL (up to 70), from the chart
alter table public.tv_trades add column if not exists after_sl_result text; -- 'tp1' = came back to TP1 within the limit, 'over' = went past the limit
alter table public.tv_trades add column if not exists opened_at timestamptz; -- when E1 filled (the OB became active), from the chart
alter table public.tv_trades add column if not exists pot text; -- Bounce Back OB script: ADX / trend pot at the first fill (P1 / P2 / P3)
alter table public.tv_trades add column if not exists exit_price numeric; -- Bounce Schedule: exit price of a trade closed at the session end 02:45 PKT
-- Bounce Schedule: result "closed" = closed at the session end 02:45 PKT
alter table public.tv_trades drop constraint if exists tv_trades_result_check;
-- Bounce Schedule first-touch rule: result "blocked" = order block NOT traded (its first E1 touch was blocked), with the reason
alter table public.tv_trades drop constraint if exists tv_trades_result_check;
alter table public.tv_trades add constraint tv_trades_result_check check (result in ('target', 'be', 'worked', 'fail', 'closed', 'blocked'));
alter table public.tv_trades add column if not exists reason text;        -- result "blocked": why the first touch was not traded (pot / session / news ...)
alter table public.tv_trades add column if not exists er20 numeric;       -- daily ER20 (efficiency ratio of the last 20 daily closes, up to yesterday) at the first fill / touch
alter table public.tv_trades add column if not exists range_ratio numeric; -- yesterday's daily true range / SMA(20) of the daily true range, at the first fill / touch
alter table public.tv_trades add column if not exists gate_info text;   -- Bounce Gate: the gate log of the zone (base, gap14, gap50, structure, fast, zone break, rule fired, trend used, pot, decision ...)
alter table public.tv_trades add column if not exists virtual_info text;   -- Bounce Gate: candle unix | virtual result | Golden Strike | Golden Split | Golden Run P/L (USD, 1 lot at E1)

-- M1 Data page: raw 1-minute candles from the TradingView "M1 Feed" script (alert webhook -> /api/m1-feed, every hour)
create table if not exists public.m1_candles (
  symbol text not null,
  t timestamptz not null,          -- candle open time (UTC)
  o numeric not null,
  h numeric not null,
  l numeric not null,
  c numeric not null,
  v numeric,                       -- TradingView volume (tick count for OANDA)
  source text not null default 'tv',
  created_at timestamptz not null default now(),
  primary key (symbol, t)
);
alter table public.m1_candles enable row level security;
drop policy if exists "Anyone can view m1 candles" on public.m1_candles;
create policy "Anyone can view m1 candles" on public.m1_candles for select using (true);
grant select on public.m1_candles to anon, authenticated;
grant select, insert, update on public.m1_candles to service_role;
-- M1 Data page (15 Dec 2026): "Delete the uploaded candles" removes a wrong CSV upload (only source 'csv-upload', through /api/m1-feed)
grant delete on public.m1_candles to service_role;

-- ===== Alexior Research (/research): strategy name, YouTube link, explanation. Run this block in the Supabase SQL Editor; safe to run again =====
create table if not exists public.research_strategies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  youtube_url text,
  explanation text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.research_strategies enable row level security;
grant select on public.research_strategies to anon;
grant select, insert, update, delete on public.research_strategies to authenticated;
grant select on public.research_strategies to service_role;
drop policy if exists "Anyone can view research" on public.research_strategies;
create policy "Anyone can view research" on public.research_strategies for select using (true);
drop policy if exists "Signed-in users can add research" on public.research_strategies;
create policy "Signed-in users can add research" on public.research_strategies for insert to authenticated with check (true);
drop policy if exists "Signed-in users can update research" on public.research_strategies;
create policy "Signed-in users can update research" on public.research_strategies for update to authenticated using (true) with check (true);
drop policy if exists "Signed-in users can delete research" on public.research_strategies;
create policy "Signed-in users can delete research" on public.research_strategies for delete to authenticated using (true);

-- ===== News (/news): the economic calendar, kept week after week. Filled by /api/news-sync. Run this block in the Supabase SQL Editor; safe to run again =====
create table if not exists public.news_events (
  id text primary key,                       -- "<time ISO>|<currency>|<title>"
  title text not null,
  country text not null,                     -- currency: USD, EUR, ...
  impact text not null,                      -- High / Medium / Low / Holiday
  at timestamptz not null,                   -- the release time
  week_start date not null,                  -- the calendar week (Sunday, New York date)
  forecast text not null default '',
  previous text not null default '',
  fetched_at timestamptz not null default now()
);
create index if not exists news_events_at on public.news_events (at);
alter table public.news_events enable row level security;
grant select on public.news_events to anon, authenticated;
grant select, insert, update, delete on public.news_events to service_role;
drop policy if exists "Anyone can view news" on public.news_events;
create policy "Anyone can view news" on public.news_events for select using (true);
-- News for gold: news added by hand by the admin (source 'manual'), and the actual figure / a note on any row
alter table public.news_events add column if not exists source text not null default 'feed';   -- feed = the calendar, manual = added on the page
alter table public.news_events add column if not exists actual text not null default '';
alter table public.news_events add column if not exists note text not null default '';
-- 18 Dec: where the actual figure came from: fxstreet / fxempire (filled by /api/news-sync), manual (the admin), import (a CSV file)
alter table public.news_events add column if not exists actual_source text not null default '';
grant select, insert, update, delete on public.news_events to authenticated;
drop policy if exists "Signed-in users can add news" on public.news_events;
create policy "Signed-in users can add news" on public.news_events for insert to authenticated with check (true);
drop policy if exists "Signed-in users can update news" on public.news_events;
create policy "Signed-in users can update news" on public.news_events for update to authenticated using (true) with check (true);
drop policy if exists "Signed-in users can delete news" on public.news_events;
create policy "Signed-in users can delete news" on public.news_events for delete to authenticated using (true);

-- ===== Part K readings (Golden Gate / Golden Signals): the 15-minute trend, H4 Supertrend, clear-trend and EMA cell of each Golden row after kmove.json,
-- worked out on the site from m1_candles. Filled by /api/tv-sync. Run this block in the Supabase SQL Editor; safe to run again =====
create table if not exists public.k_readings (
  key text primary key,                      -- the tv_trades key without "XAUUSD|"
  v text not null default '',                -- JSON [t15, s4, pos, cell, clear, kdir]; '' = not enough 1-minute data yet (tried again after an hour)
  entry timestamptz,                         -- the entry minute the reading is taken at
  computed_at timestamptz not null default now()
);
alter table public.k_readings enable row level security;
grant select on public.k_readings to anon, authenticated;
grant select, insert, update on public.k_readings to service_role;
drop policy if exists "Anyone can view k readings" on public.k_readings;
create policy "Anyone can view k readings" on public.k_readings for select using (true);

-- ===== Demo accounts (16 Dec, point 0): ONE kill switch for all 7 MT5 demo accounts + the guard events the EAs send.
-- Written only by /api/demo-control (service role). Run this block in the Supabase SQL Editor; safe to run again =====
create table if not exists public.demo_control (
  id int primary key default 1 check (id = 1),   -- one row
  kill boolean not null default false,           -- true = every Golden EA closes everything and opens nothing
  note text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.demo_control (id) values (1) on conflict (id) do nothing;
create table if not exists public.demo_guard_events (
  id bigserial primary key,
  t timestamptz not null default now(),          -- when the guard fired (EA time, UTC)
  account text not null,                         -- Golden Bounce / Break / Rebound / Reclaim / Gate combined / Signals / Harvest
  login bigint,                                  -- MT5 account number
  kind text not null,                            -- NO STOP LOSS, STOP LOSS KEPT, LOT CAPPED, MAX LOTS, DAILY STOP, EQUITY STOP, KILL SWITCH, NEW TRADE REFUSED, WORST OPEN (page only)
  detail text not null default '',
  ticket bigint
);
create index if not exists demo_guard_events_t on public.demo_guard_events (t desc);
alter table public.demo_control enable row level security;
alter table public.demo_guard_events enable row level security;
grant select on public.demo_control, public.demo_guard_events to anon, authenticated;
grant select, insert, update on public.demo_control, public.demo_guard_events to service_role;
grant usage, select on sequence public.demo_guard_events_id_seq to service_role;
drop policy if exists "Anyone can view demo control" on public.demo_control;
create policy "Anyone can view demo control" on public.demo_control for select using (true);
drop policy if exists "Anyone can view demo guard events" on public.demo_guard_events;
create policy "Anyone can view demo guard events" on public.demo_guard_events for select using (true);
-- the demo record of every Golden EA trade (point 5): account|play|chart|tier|lots|signal|entry|entry price|first fill|planned|stop|exit|exit price|net USD|spread|login|lot used|open
alter table public.trade_entries add column if not exists demo_info text;

-- ===== M1 Data page, higher-timeframe uploads (21 Dec 2026): an H1 / D1 CSV file goes here, never into m1_candles (that table
-- stays 1-minute only). Run this block in the Supabase SQL Editor; safe to run again =====
create table if not exists public.htf_candles (
  symbol text not null,
  tf text not null check (tf in ('M5', 'M15', 'M30', 'H1', 'H4', 'D1')),
  t timestamptz not null,          -- candle open time (UTC)
  o numeric not null,
  h numeric not null,
  l numeric not null,
  c numeric not null,
  v numeric,
  source text not null default 'csv-upload',
  created_at timestamptz not null default now(),
  primary key (symbol, tf, t)
);
alter table public.htf_candles enable row level security;
drop policy if exists "Anyone can view htf candles" on public.htf_candles;
create policy "Anyone can view htf candles" on public.htf_candles for select using (true);
grant select on public.htf_candles to anon, authenticated;
grant select, insert, update, delete on public.htf_candles to service_role;
-- the H1 / D1 files uploaded before 21 Dec were stored in m1_candles: moved here (EURUSD H1 2011-2020; XAUUSD D1 2011 to
-- 16 Mar 2018 and H1 19 Mar to 13 Sep 2018 21:00; XAUUSD 1-minute candles start 13 Sep 2018 21:17)
insert into public.htf_candles (symbol, tf, t, o, h, l, c, v, source, created_at)
  select symbol, 'H1', t, o, h, l, c, v, source, created_at from public.m1_candles
  where symbol = 'EURUSD' and source = 'csv-upload' and t < '2021-01-01' on conflict do nothing;
insert into public.htf_candles (symbol, tf, t, o, h, l, c, v, source, created_at)
  select symbol, 'D1', t, o, h, l, c, v, source, created_at from public.m1_candles
  where symbol = 'XAUUSD' and source = 'csv-upload' and t < '2018-03-17' on conflict do nothing;
insert into public.htf_candles (symbol, tf, t, o, h, l, c, v, source, created_at)
  select symbol, 'H1', t, o, h, l, c, v, source, created_at from public.m1_candles
  where symbol = 'XAUUSD' and source = 'csv-upload' and t >= '2018-03-17' and t <= '2018-09-13 21:00:00+00' on conflict do nothing;
delete from public.m1_candles m where m.source = 'csv-upload' and m.t < '2021-01-01' and m.symbol in ('EURUSD', 'XAUUSD')
  and exists (select 1 from public.htf_candles h where h.symbol = m.symbol and h.t = m.t);

-- ============================================================================================================================
-- tv_trade_changes (21 Dec, item 3): the change log of the frozen Golden rows. A Golden row (BGXI / GBRK / GRB / GRC) of a
-- trading day older than the last 3 trading days keeps every value it has; when a Pine resend of the history would change a value,
-- the sync writes the change here instead (once per key / column / new value) and leaves the row as it was.
-- ============================================================================================================================
create table if not exists public.tv_trade_changes (
  id bigserial primary key,
  at timestamptz not null default now(),
  key text not null,
  col text not null,
  old_v text not null default '',
  new_v text not null default '',
  unique (key, col, new_v)
);
create index if not exists tv_trade_changes_at_idx on public.tv_trade_changes (at desc);
alter table public.tv_trade_changes enable row level security;
grant select on public.tv_trade_changes to anon, authenticated;
grant select, insert, update on public.tv_trade_changes to service_role;
grant usage, select on sequence public.tv_trade_changes_id_seq to service_role;
drop policy if exists "Anyone can view the frozen row changes" on public.tv_trade_changes;
create policy "Anyone can view the frozen row changes" on public.tv_trade_changes for select using (true);

-- Data series (21 Dec): ONE table for every series that is not a price candle (yields such as DFII10, COT positions,
-- China gold reserves, ...): series_id, as_of (the date the number is about), available_from_utc (when the world could first
-- see it), value, unit, source. One row = one number; missing days are not written. Written by /api/data-series (service role,
-- the Data Series page upload), read by the page and the connector (data_series tool) with the publishable key.
create table if not exists public.data_series (
  series_id text not null,
  as_of date not null,
  available_from_utc timestamptz not null,
  value numeric not null,
  unit text not null default '',
  source text not null default '',
  loaded_at timestamptz not null default now(),
  primary key (series_id, as_of)
);
create index if not exists data_series_avail_idx on public.data_series (series_id, available_from_utc);
alter table public.data_series enable row level security;
grant select on public.data_series to anon, authenticated;
grant select, insert, update, delete on public.data_series to service_role;
drop policy if exists "Anyone can read the data series" on public.data_series;
create policy "Anyone can read the data series" on public.data_series for select using (true);
create or replace view public.data_series_list with (security_invoker = true) as
  select series_id, count(*)::int as rows, min(as_of) as first_as_of, max(as_of) as last_as_of,
         max(available_from_utc) as last_available_utc, max(unit) as unit, max(source) as source, max(loaded_at) as loaded_at
  from public.data_series group by series_id;
grant select on public.data_series_list to anon, authenticated, service_role;

-- Tick data (22 Dec): one row per minute (UTC) that sums up the ticks of that minute, for every symbol (XAUUSD_DUKA =
-- gold from Dukascopy first), apart from the candle tables. open..close = bid; mid_* = (bid + ask) / 2 (the main price); ticks,
-- up / down / unchanged = ticks with the mid higher / lower / the same as the tick before; spread = ask - bid; vol_sum = the tick
-- file's Volume summed; max_gap_s = the longest pause between two ticks. Written by /api/tick-data (service role, the Tick Data
-- page): upsert by (symbol, m), so a minute uploaded again replaces its row. Read by the page and the connector (tick_summary).
create table if not exists public.tick_summary (
  symbol text not null,
  m timestamptz not null,
  open double precision, high double precision, low double precision, close double precision,
  mid_open double precision, mid_high double precision, mid_low double precision, mid_close double precision,
  ticks integer, up integer, down integer,
  spread_avg double precision, spread_max double precision, vol_sum double precision,
  unchanged integer, max_gap_s double precision,
  source text not null default '',
  loaded_at timestamptz not null default now(),
  primary key (symbol, m)
);
alter table public.tick_summary enable row level security;
grant select on public.tick_summary to anon, authenticated;
grant select, insert, update, delete on public.tick_summary to service_role;
drop policy if exists "Anyone can read the tick summary" on public.tick_summary;
create policy "Anyone can read the tick summary" on public.tick_summary for select using (true);
create or replace view public.tick_summary_list with (security_invoker = true) as
  select symbol, count(*)::int as rows, min(m) as first_m, max(m) as last_m, max(source) as source, max(loaded_at) as loaded_at
  from public.tick_summary group by symbol;
grant select on public.tick_summary_list to anon, authenticated, service_role;

-- Seconds (23 Dec open list B6): one row per second (UTC) per symbol from the MT5 tick feed (GoldenTickFeed.mq5 v2 on the VPS,
-- PrimeXBT XAUUSDp as XAUUSD_PXBT): open / high / low / close of the mid ((bid + ask) / 2) of the ticks in that second, ticks =
-- how many, spread = ask - bid (average and largest). Written by /api/live-tick (service role): upsert by (symbol, s). Read by the
-- connector (tick_seconds) and the pages.
create table if not exists public.tick_seconds (
  symbol text not null,
  s timestamptz not null,
  open double precision, high double precision, low double precision, close double precision,
  ticks integer, spread_avg double precision, spread_max double precision,
  source text not null default '',
  primary key (symbol, s)
);
alter table public.tick_seconds enable row level security;
grant select on public.tick_seconds to anon, authenticated;
grant select, insert, update, delete on public.tick_seconds to service_role;
drop policy if exists "Anyone can read the seconds" on public.tick_seconds;
create policy "Anyone can read the seconds" on public.tick_seconds for select using (true);
