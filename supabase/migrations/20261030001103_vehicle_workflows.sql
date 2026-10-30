-- Extend the existing private transaction boundary; application data stays server-only.
create index ranna_commands_join_window on public.ranna_commands(workspace_id,created_at) where action='guest.join';

create or replace function public.ranna_commit(wid uuid, expected_version bigint, next_data jsonb, rid uuid, actor_id text, action_name text, event jsonb default null)
returns boolean language plpgsql set search_path = '' as $$
declare current_version bigint; current_data jsonb; item jsonb; k text; ev jsonb;
begin
  select version,data into current_version,current_data from public.ranna_workspaces where id=wid for update;
  if current_version is null then raise exception 'Workspace missing'; end if;
  if exists(select 1 from public.ranna_commands where workspace_id=wid and request_id=rid) then return false; end if;
  if current_version <> expected_version then return false; end if;
  if actor_id like 'join:%' then
    if action_name <> 'guest.join' or actor_id <> 'join:' || wid::text || ':' || coalesce(current_data #>> '{business,joinVersion}','0')
      or coalesce((current_data #>> '{business,joinEnabled}')::boolean,false) is not true
      or coalesce((current_data #>> '{business,waitlist}')::boolean,false) is not true
      or coalesce((current_data #>> '{business,configured}')::boolean,false) is not true
      then raise exception 'Online check-in unavailable'; end if;
    if (select count(*) from public.ranna_commands where workspace_id=wid and action='guest.join' and created_at>now()-interval '1 minute') >= 20
      or (select count(*) from public.ranna_commands where workspace_id=wid and action='guest.join' and created_at>now()-interval '1 hour') >= 200
      then raise exception 'Check-in rate limit reached'; end if;
  elsif actor_id = 'system:queue' then
    if action_name <> 'queue.expire' then raise exception 'Invalid system action'; end if;
  elsif actor_id like 'ticket:%' then
    if action_name not in ('alert.acknowledge','guest.status') then raise exception 'Invalid customer action'; end if;
  elsif not exists (
    select 1 from public.ranna_members where workspace_id=wid and user_id::text=actor_id and revoked_at is null
      and (role='owner' or (role='cashier' and action_name in ('ticket.create','guest.create','guest.member','member.create','member.redeem','member.renew'))
        or (role='counter' and action_name in ('ticket.status','guest.status','guest.start','guest.extend')))
  ) then raise exception 'Membership revoked or insufficient role'; end if;
  update public.ranna_workspaces set data=next_data,version=version+1 where id=wid;
  insert into public.ranna_commands(workspace_id,request_id,actor,action) values(wid,rid,actor_id,action_name);
  foreach k in array array['ticket','guest'] loop
    for item in select value from jsonb_array_elements(next_data -> case when k='ticket' then 'tickets' else 'guests' end) loop
      if item->>'status' in ('collected','cancelled','seated','no_show','completed') then
        insert into public.ranna_ticket_archive(workspace_id,kind,id,data) values(wid,k,(item->>'id')::uuid,item)
          on conflict(workspace_id,kind,id) do update set data=excluded.data;
        delete from public.ranna_subscriptions where workspace_id=wid and kind=k and target_id=(item->>'id')::uuid;
      end if;
    end loop;
  end loop;
  if event is not null then
    for ev in select value from jsonb_array_elements(case when jsonb_typeof(event)='array' then event else jsonb_build_array(event) end) loop
    insert into public.ranna_push_jobs(workspace_id,kind,target_id,ready_at)
      values(wid,ev->>'kind',(ev->>'id')::uuid,(ev->>'readyAt')::bigint) on conflict do nothing;
    end loop;
  end if;
  return true;
end $$;

-- Bounded scheduler discovery. No public table or function grants are introduced.
create function public.ranna_due_queues() returns table(id uuid) language sql set search_path = '' as $$
  select w.id from public.ranna_workspaces w
  where exists (select 1 from jsonb_array_elements(w.data->'guests') g
    where g->>'status'='called' and g->>'skipMode'='auto'
    and (g->>'deadlineAt')::bigint <= (extract(epoch from now())*1000)::bigint)
  order by w.id limit 50;
$$;
revoke all on function public.ranna_due_queues() from public,anon,authenticated;
grant execute on function public.ranna_due_queues() to service_role;

create or replace function public.ranna_subscribe(sid text,wid uuid,k text,tid uuid,sub jsonb,lang text,access_token text)
returns boolean language plpgsql set search_path = '' as $$
declare snapshot jsonb;
begin
  -- A workspace row lock serializes the device limit across serverless instances.
  select data into snapshot from public.ranna_workspaces where id=wid for update;
  if k not in ('ticket','guest') or not exists (
    select 1 from jsonb_array_elements(snapshot -> case when k='ticket' then 'tickets' else 'guests' end) entry
    where entry->>'id'=tid::text and entry->>'status' in ('preparing','ready','waiting','called','in_service')
  ) then return false; end if;
  delete from public.ranna_subscriptions where workspace_id=wid and expires_at<=now();
  if not exists(select 1 from public.ranna_subscriptions where id=sid) and
    (select count(*) from public.ranna_subscriptions where workspace_id=wid and kind=k and target_id=tid)>=5 then return false; end if;
  insert into public.ranna_subscriptions(id,workspace_id,kind,target_id,subscription,language,token,expires_at)
    values(sid,wid,k,tid,sub,lang,access_token,now()+interval '24 hours')
    on conflict(id) do update set subscription=excluded.subscription,language=excluded.language,token=excluded.token,expires_at=excluded.expires_at;
  return true;
end $$;
