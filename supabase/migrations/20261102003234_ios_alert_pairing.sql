-- Anonymous device capabilities, never customer identity. Only the server can use these tables/RPC.
create table public.ranna_alert_pairs (
  browser_hash text primary key check(browser_hash ~ '^[a-f0-9]{64}$'),
  app_hash text unique check(app_hash ~ '^[a-f0-9]{64}$'),
  offer_hash text unique,
  offer_expires_at timestamptz,
  expires_at timestamptz not null default now() + interval '90 days',
  subscription jsonb,
  language text not null default 'ar' check(language in ('ar','en')),
  latest_token text,
  latest_exp bigint,
  updated_at timestamptz not null default now()
);
create table public.ranna_alert_pair_visits (
  browser_hash text not null references public.ranna_alert_pairs on delete cascade,
  workspace_id uuid not null references public.ranna_workspaces on delete cascade,
  kind text not null check(kind in ('ticket','guest')),
  target_id uuid not null,
  subscription_id text not null,
  muted boolean not null default false,
  primary key(browser_hash,workspace_id,kind,target_id)
);
create index on public.ranna_alert_pair_visits(workspace_id);
alter table public.ranna_alert_pairs enable row level security;
alter table public.ranna_alert_pair_visits enable row level security;
revoke all on public.ranna_alert_pairs,public.ranna_alert_pair_visits from public,anon,authenticated;
grant all on public.ranna_alert_pairs,public.ranna_alert_pair_visits to service_role;

-- One lock serializes token consumption, enrollment, mute and revocation. The API
-- verifies ticket capabilities and push endpoints before invoking this service-only RPC.
create function public.ranna_alert_pair(
  operation text, browser_key text default null, app_key text default null,
  offer_key text default null, access_token text default null,
  wid uuid default null, k text default null, tid uuid default null,
  sub jsonb default null, lang text default 'ar', ticket_exp bigint default null
) returns jsonb language plpgsql set search_path='' as $$
declare p public.ranna_alert_pairs; expired public.ranna_alert_pairs; sid text; fresh boolean; ok boolean; is_muted boolean; accepted bigint;
begin
  if operation='offer' then
    -- Expiry also removes managed ticket subscriptions, not just the pairing record.
    for expired in select * from public.ranna_alert_pairs where expires_at<=now() order by browser_hash for update loop
      delete from public.ranna_subscriptions where id in (
        select subscription_id from public.ranna_alert_pair_visits where browser_hash=expired.browser_hash
      );
      delete from public.ranna_alert_pairs where browser_hash=expired.browser_hash;
    end loop;
    insert into public.ranna_alert_pairs(browser_hash,offer_hash,offer_expires_at,latest_token,latest_exp)
      values(browser_key,offer_key,now()+interval '10 minutes',access_token,ticket_exp)
      on conflict(browser_hash) do update set offer_hash=excluded.offer_hash,
        offer_expires_at=excluded.offer_expires_at,latest_token=excluded.latest_token,latest_exp=excluded.latest_exp;
    return jsonb_build_object('offered',true);
  end if;
  if operation='connect' then
    select * into p from public.ranna_alert_pairs where offer_hash=offer_key and offer_expires_at>now() and expires_at>now() for update;
    if not found then return jsonb_build_object('invalid',true); end if;
    -- Replacing an installed app revokes the previous app and its managed enrollments.
    delete from public.ranna_subscriptions where id in (select subscription_id from public.ranna_alert_pair_visits where browser_hash=p.browser_hash);
    delete from public.ranna_alert_pair_visits where browser_hash=p.browser_hash;
    update public.ranna_alert_pairs set app_hash=app_key,offer_hash=null,offer_expires_at=null,
      subscription=null,updated_at=now() where browser_hash=p.browser_hash;
    return jsonb_build_object('paired',true,'token',p.latest_token);
  end if;
  select * into p from public.ranna_alert_pairs where
    ((browser_key is not null and browser_hash=browser_key) or (app_key is not null and app_hash=app_key))
    and expires_at>now() for update;
  if not found then return jsonb_build_object('paired',false,'enabled',false); end if;
  if operation='disconnect' then
    delete from public.ranna_subscriptions where id in (select subscription_id from public.ranna_alert_pair_visits where browser_hash=p.browser_hash);
    delete from public.ranna_alert_pairs where browser_hash=p.browser_hash;
    return jsonb_build_object('paired',false,'enabled',false);
  end if;
  if operation='status' then
    return jsonb_build_object('paired',p.app_hash is not null,'enabled',p.subscription is not null,'token',case when app_key is not null then p.latest_token end);
  end if;
  if operation='register' then
    if app_key is null then raise exception 'App capability required'; end if;
    update public.ranna_alert_pairs set subscription=sub,language=lang,updated_at=now() where browser_hash=p.browser_hash;
    if sub is null then
      delete from public.ranna_subscriptions where id in (select subscription_id from public.ranna_alert_pair_visits where browser_hash=p.browser_hash);
      return jsonb_build_object('paired',true,'enabled',false);
    end if;
    -- Refresh existing ticket endpoints/keys too, preserving their acceptance ledgers.
    update public.ranna_subscriptions set subscription=sub,language=lang where id in (
      select subscription_id from public.ranna_alert_pair_visits where browser_hash=p.browser_hash and not muted
    );
    return jsonb_build_object('paired',true);
  end if;
  if operation not in ('enroll','enable','mute') then raise exception 'Invalid pairing operation'; end if;
  sid := 'pair:'||p.browser_hash||':'||wid::text||':'||k||':'||tid::text;
  select muted into is_muted from public.ranna_alert_pair_visits where browser_hash=p.browser_hash and workspace_id=wid and kind=k and target_id=tid;
  if operation='mute' then
    delete from public.ranna_subscriptions where id=sid;
    insert into public.ranna_alert_pair_visits values(p.browser_hash,wid,k,tid,sid,true)
      on conflict(browser_hash,workspace_id,kind,target_id) do update set muted=true;
    return jsonb_build_object('paired',p.app_hash is not null,'enabled',false,'muted',true);
  end if;
  update public.ranna_alert_pairs set latest_token=access_token,latest_exp=ticket_exp,updated_at=now() where browser_hash=p.browser_hash and (latest_exp is null or latest_exp<=ticket_exp);
  if is_muted and operation<>'enable' then return jsonb_build_object('paired',true,'enabled',false,'muted',true); end if;
  if p.app_hash is null or p.subscription is null then return jsonb_build_object('paired',p.app_hash is not null,'enabled',false); end if;
  -- An already-installed app may have enrolled this endpoint before pairing.
  -- Transfer that enrollment without spending a second device slot or repeating an accepted alert.
  perform 1 from public.ranna_workspaces where id=wid for update;
  select max(last_ready_at) into accepted from public.ranna_subscriptions where workspace_id=wid and kind=k and target_id=tid
    and subscription->>'endpoint'=p.subscription->>'endpoint' and id not like 'pair:%';
  delete from public.ranna_subscriptions where workspace_id=wid and kind=k and target_id=tid
    and subscription->>'endpoint'=p.subscription->>'endpoint' and id not like 'pair:%';
  fresh := not exists(select 1 from public.ranna_subscriptions where id=sid and expires_at>now());
  ok := public.ranna_subscribe(sid,wid,k,tid,p.subscription,lang,access_token);
  if not ok then return jsonb_build_object('paired',true,'enabled',false,'full',true); end if;
  update public.ranna_subscriptions set expires_at=least(expires_at,p.expires_at),last_ready_at=greatest(last_ready_at,accepted) where id=sid;
  insert into public.ranna_alert_pair_visits values(p.browser_hash,wid,k,tid,sid,false)
    on conflict(browser_hash,workspace_id,kind,target_id) do update set muted=false;
  return jsonb_build_object('paired',true,'enabled',true,'fresh',fresh);
end $$;
revoke all on function public.ranna_alert_pair(text,text,text,text,text,uuid,text,uuid,jsonb,text,bigint) from public,anon,authenticated;
grant execute on function public.ranna_alert_pair(text,text,text,text,text,uuid,text,uuid,jsonb,text,bigint) to service_role;
