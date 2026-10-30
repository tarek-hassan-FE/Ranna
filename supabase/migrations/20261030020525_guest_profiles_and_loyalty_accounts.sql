-- Private identity and business-scoped visit directory. No browser data grants.
create table public.ranna_customer_accounts (
 id uuid primary key references auth.users(id) on delete cascade,
 name text not null check(length(name) between 1 and 50), email text not null,
 phone text not null, car_model text not null default '',plate text not null default '',
 consent_at timestamptz not null,updated_at timestamptz not null default now()
);
create table public.ranna_guest_profiles (
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 phone text not null, name text not null default '',car_model text not null default '',plate text not null default '',
 visits integer not null default 1 check(visits>0),last_seen timestamptz not null default now(),
 customer_id uuid references auth.users(id) on delete set null,
 primary key(workspace_id,phone)
);
create index ranna_guest_profiles_recent on public.ranna_guest_profiles(workspace_id,last_seen desc);
alter table public.ranna_customer_accounts enable row level security;
alter table public.ranna_guest_profiles enable row level security;
revoke all on public.ranna_customer_accounts,public.ranna_guest_profiles from public,anon,authenticated;
grant all on public.ranna_customer_accounts,public.ranna_guest_profiles to service_role;

-- Backfill retained history once; linked waiting/service records count as one visit.
with raw as (
 select w.id workspace_id,e.value data from public.ranna_workspaces w cross join lateral jsonb_array_elements(w.data->'guests') e
 union all select w.id,e.value from public.ranna_workspaces w cross join lateral jsonb_array_elements(w.data->'tickets') e where e.value->>'guestId' is null
 union all select workspace_id,data from public.ranna_ticket_archive where kind='guest' or (kind='ticket' and data->>'guestId' is null)
), visits as (select distinct on(workspace_id,data->>'id') workspace_id,data from raw where data->>'phone' is not null),
 counts as (select workspace_id,data->>'phone' phone,count(*)::integer visits from visits group by workspace_id,data->>'phone'),
 latest as (select distinct on(workspace_id,data->>'phone') workspace_id,data from visits order by workspace_id,data->>'phone',(data->>'createdAt')::bigint desc)
insert into public.ranna_guest_profiles(workspace_id,phone,name,car_model,plate,visits,last_seen)
select l.workspace_id,l.data->>'phone',coalesce(l.data->>'name',''),coalesce(l.data->>'carModel',''),coalesce(l.data->>'plate',''),c.visits,to_timestamp((l.data->>'createdAt')::double precision/1000)
from latest l join counts c on c.workspace_id=l.workspace_id and c.phone=l.data->>'phone';

create or replace function public.ranna_commit(wid uuid, expected_version bigint, next_data jsonb, rid uuid, actor_id text, action_name text, event jsonb default null)
returns boolean language plpgsql set search_path = '' as $$
declare current_version bigint; current_data jsonb; item jsonb; k text; ev jsonb; profile_entry jsonb;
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
  elsif actor_id like 'customer:%' then
    if action_name <> 'member.enroll' or not exists(select 1 from public.ranna_customer_accounts where id::text=substring(actor_id from 10)) then raise exception 'Verified customer account required'; end if;
  elsif actor_id like 'ticket:%' then
    if action_name not in ('alert.acknowledge','guest.status','ticket.details') then raise exception 'Invalid customer action'; end if;
  elsif not exists (
    select 1 from public.ranna_members where workspace_id=wid and user_id::text=actor_id and revoked_at is null
      and (role='owner' or (role in ('cashier','operator') and action_name in ('ticket.create','guest.create','guest.member','member.create','member.redeem','member.renew'))
        or (role in ('counter','operator') and action_name in ('ticket.status','guest.status','guest.start','guest.extend')))
  ) then raise exception 'Membership revoked or insufficient role'; end if;
  update public.ranna_workspaces set data=next_data,version=version+1 where id=wid;
  insert into public.ranna_commands(workspace_id,request_id,actor,action) values(wid,rid,actor_id,action_name);
  if action_name='guest.join' then
    select value into profile_entry from jsonb_array_elements(next_data->'guests') where value->>'id'=rid::text;
  elsif action_name='ticket.details' then
    select value into profile_entry from jsonb_array_elements(next_data->'tickets') where value->>'id'=substring(actor_id from 8);
  end if;
  if profile_entry->>'phone' is not null then
    insert into public.ranna_guest_profiles(workspace_id,phone,name,car_model,plate)
    values(wid,profile_entry->>'phone',coalesce(profile_entry->>'name',''),coalesce(profile_entry->>'carModel',''),coalesce(profile_entry->>'plate',''))
    on conflict(workspace_id,phone) do update set name=case when excluded.name<>'' then excluded.name else ranna_guest_profiles.name end,
      car_model=excluded.car_model,plate=excluded.plate,visits=ranna_guest_profiles.visits+1,last_seen=now();
  end if;
  if action_name='member.enroll' then
    select value into profile_entry from jsonb_array_elements(next_data->'members') where value->>'customerId'=substring(actor_id from 10);
    if profile_entry is null then raise exception 'Customer membership missing'; end if;
    update public.ranna_guest_profiles set customer_id=(substring(actor_id from 10))::uuid where workspace_id=wid and phone=profile_entry->>'phone' and (customer_id is null or customer_id::text=substring(actor_id from 10));
  end if;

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
