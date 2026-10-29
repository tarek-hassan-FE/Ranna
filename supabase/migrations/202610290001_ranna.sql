-- Private application tables. All access is mediated by verified server routes.
create table public.ranna_workspaces (
  id uuid primary key references auth.users(id),
  data jsonb not null,
  version bigint not null default 0,
  created_at timestamptz not null default now()
);
create table public.ranna_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.ranna_workspaces(id),
  email text not null unique check (email = lower(email)),
  user_id uuid references auth.users(id),
  role text not null check (role in ('owner','cashier','counter','display')),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.ranna_commands (
  workspace_id uuid not null references public.ranna_workspaces(id),
  request_id uuid not null,
  actor text not null,
  action text not null,
  created_at timestamptz not null default now(),
  primary key(workspace_id, request_id)
);
create table public.ranna_ticket_archive (
  workspace_id uuid not null references public.ranna_workspaces(id),
  kind text not null,
  id uuid not null,
  data jsonb not null,
  primary key(workspace_id,kind,id)
);
create table public.ranna_subscriptions (
  id text primary key,
  workspace_id uuid not null references public.ranna_workspaces(id),
  kind text not null check(kind in ('ticket','guest')),
  target_id uuid not null,
  subscription jsonb not null,
  language text not null check(language in ('en','ar')),
  token text not null,
  last_ready_at bigint,
  expires_at timestamptz not null
);
create index on public.ranna_subscriptions(workspace_id,kind,target_id);
create table public.ranna_push_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.ranna_workspaces(id),
  kind text not null check(kind in ('ticket','guest')),
  target_id uuid not null,
  ready_at bigint not null,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  completed_at timestamptz,
  unique(workspace_id,kind,target_id,ready_at)
);
create index on public.ranna_push_jobs(next_attempt_at) where completed_at is null;
alter table public.ranna_workspaces enable row level security;
alter table public.ranna_members enable row level security;
alter table public.ranna_commands enable row level security;
alter table public.ranna_ticket_archive enable row level security;
alter table public.ranna_subscriptions enable row level security;
alter table public.ranna_push_jobs enable row level security;
revoke all on public.ranna_workspaces,public.ranna_members,public.ranna_commands,public.ranna_ticket_archive,public.ranna_subscriptions,public.ranna_push_jobs from anon,authenticated;
grant all on public.ranna_workspaces,public.ranna_members,public.ranna_commands,public.ranna_ticket_archive,public.ranna_subscriptions,public.ranna_push_jobs to service_role;

create function public.ranna_provision_owner(actor uuid, actor_email text, initial_data jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.ranna_workspaces(id,data) values(actor,initial_data) on conflict do nothing;
  insert into public.ranna_members(workspace_id,email,user_id,role)
    values(actor,lower(actor_email),actor,'owner') on conflict(email) do nothing;
end $$;

-- CAS, durable request deduplication, archive and notification outbox are one transaction.
create function public.ranna_commit(wid uuid, expected_version bigint, next_data jsonb, rid uuid, actor_id text, action_name text, event jsonb default null)
returns boolean language plpgsql set search_path = '' as $$
declare current_version bigint; item jsonb; k text;
begin
  select version into current_version from public.ranna_workspaces where id=wid for update;
  if current_version is null then raise exception 'Workspace missing'; end if;
  if exists(select 1 from public.ranna_commands where workspace_id=wid and request_id=rid) then return false; end if;
  if current_version <> expected_version then return false; end if;
  if actor_id not like 'ticket:%' and not exists (
    select 1 from public.ranna_members where workspace_id=wid and user_id::text=actor_id and revoked_at is null
      and (role='owner' or (role='cashier' and action_name in ('ticket.create','guest.create'))
        or (role='counter' and action_name in ('ticket.status','guest.status')))
  ) then raise exception 'Membership revoked or insufficient role'; end if;
  update public.ranna_workspaces set data=next_data,version=version+1 where id=wid;
  insert into public.ranna_commands(workspace_id,request_id,actor,action) values(wid,rid,actor_id,action_name);
  foreach k in array array['ticket','guest'] loop
    for item in select value from jsonb_array_elements(next_data -> case when k='ticket' then 'tickets' else 'guests' end) loop
      if item->>'status' in ('collected','cancelled','seated','no_show') then
        insert into public.ranna_ticket_archive(workspace_id,kind,id,data) values(wid,k,(item->>'id')::uuid,item)
          on conflict(workspace_id,kind,id) do update set data=excluded.data;
        delete from public.ranna_subscriptions where workspace_id=wid and kind=k and target_id=(item->>'id')::uuid;
      end if;
    end loop;
  end loop;
  if event is not null then
    insert into public.ranna_push_jobs(workspace_id,kind,target_id,ready_at)
      values(wid,event->>'kind',(event->>'id')::uuid,(event->>'readyAt')::bigint) on conflict do nothing;
  end if;
  return true;
end $$;

create function public.ranna_subscribe(sid text,wid uuid,k text,tid uuid,sub jsonb,lang text,access_token text)
returns boolean language plpgsql set search_path = '' as $$
begin
  -- A workspace row lock serializes the device limit across serverless instances.
  perform 1 from public.ranna_workspaces where id=wid for update;
  delete from public.ranna_subscriptions where workspace_id=wid and expires_at<=now();
  if not exists(select 1 from public.ranna_subscriptions where id=sid) and
    (select count(*) from public.ranna_subscriptions where workspace_id=wid and kind=k and target_id=tid)>=5 then return false; end if;
  insert into public.ranna_subscriptions(id,workspace_id,kind,target_id,subscription,language,token,expires_at)
    values(sid,wid,k,tid,sub,lang,access_token,now()+interval '24 hours')
    on conflict(id) do update set subscription=excluded.subscription,language=excluded.language,token=excluded.token,expires_at=excluded.expires_at;
  return true;
end $$;

create function public.ranna_claim_jobs(only_workspace uuid default null)
returns setof public.ranna_push_jobs language sql set search_path = '' as $$
  update public.ranna_push_jobs set attempts=attempts+1,next_attempt_at=now()+interval '60 seconds'
  where id in (select id from public.ranna_push_jobs where completed_at is null and next_attempt_at<=now()
    and (only_workspace is null or workspace_id=only_workspace) order by next_attempt_at for update skip locked limit 20)
  returning *;
$$;
revoke all on function public.ranna_provision_owner(uuid,text,jsonb), public.ranna_commit(uuid,bigint,jsonb,uuid,text,text,jsonb), public.ranna_subscribe(text,uuid,text,uuid,jsonb,text,text), public.ranna_claim_jobs(uuid) from public,anon,authenticated;
grant execute on function public.ranna_provision_owner(uuid,text,jsonb), public.ranna_commit(uuid,bigint,jsonb,uuid,text,text,jsonb), public.ranna_subscribe(text,uuid,text,uuid,jsonb,text,text), public.ranna_claim_jobs(uuid) to service_role;
