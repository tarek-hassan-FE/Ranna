-- Durable fixed-window budgets shared by all application instances.
-- Keys are domain-separated HMACs; no raw email, IP, or bearer token is stored.
create table public.ranna_rate_buckets (
  bucket text primary key check (bucket ~ '^[a-f0-9]{64}$'),
  started_at timestamptz not null,
  expires_at timestamptz not null,
  hits integer not null check (hits > 0)
);
create index ranna_rate_buckets_expiry on public.ranna_rate_buckets(expires_at);
alter table public.ranna_rate_buckets enable row level security;
revoke all on public.ranna_rate_buckets from public, anon, authenticated;
grant select,insert,update,delete on public.ranna_rate_buckets to service_role;

create function public.ranna_rate_limit(bucket text, maximum integer, seconds integer)
returns jsonb language plpgsql set search_path='' as $$
declare window_now timestamptz := clock_timestamp(); value public.ranna_rate_buckets;
begin
  if bucket is null or maximum is null or seconds is null or bucket !~ '^[a-f0-9]{64}$' or maximum not between 1 and 10000 or seconds not between 1 and 86400 then
    raise exception 'Invalid rate policy';
  end if;
  -- Bounded housekeeping of expired counters only; audit/history tables are untouched.
  delete from public.ranna_rate_buckets b where b.bucket in
    (select e.bucket from public.ranna_rate_buckets e where e.expires_at < window_now order by e.expires_at,e.bucket limit 500 for update skip locked);
  insert into public.ranna_rate_buckets as b values(bucket,window_now,window_now+make_interval(secs=>seconds),1)
  on conflict on constraint ranna_rate_buckets_pkey do update set
    hits=case when b.expires_at<=window_now then 1 else least(b.hits+1,maximum+1) end,
    started_at=case when b.expires_at<=window_now then window_now else b.started_at end,
    expires_at=case when b.expires_at<=window_now then window_now+make_interval(secs=>seconds) else b.expires_at end
  returning * into value;
  return jsonb_build_object('allowed',value.hits<=maximum,'retryAfter',greatest(1,ceil(extract(epoch from value.expires_at-window_now))::integer));
end $$;
revoke all on function public.ranna_rate_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.ranna_rate_limit(text,integer,integer) to service_role;
