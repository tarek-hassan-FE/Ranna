-- Atomic package enforcement; counts are durable intake commands, not current active cards.
alter table public.ranna_members drop constraint ranna_members_role_check;
alter table public.ranna_members add constraint ranna_members_role_check check(role in ('owner','admin','cashier','counter','operator','display'));
-- Display-only accounts are retired. Preserve the record for audit/recovery.
update public.ranna_members set revoked_at=coalesce(revoked_at,now()) where role='display';
create index ranna_monthly_intake on public.ranna_commands(workspace_id,created_at) where action in ('ticket.create','guest.create','guest.join');

create function public.ranna_plan_usage(wid uuid) returns jsonb language plpgsql set search_path='' as $$
declare p public.ranna_business_plans%rowtype; used bigint; started timestamptz; finish timestamptz;
begin
  select * into strict p from public.ranna_business_plans where workspace_id=wid;
  started := date_trunc('month',now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
  finish := (date_trunc('month',now() at time zone 'Africa/Cairo')+interval '1 month') at time zone 'Africa/Cairo';
  select count(*) into used from public.ranna_commands where workspace_id=wid and action in ('ticket.create','guest.create','guest.join') and created_at>=started and created_at<finish;
  return jsonb_build_object('selected_plan',p.selected_plan,'used',used,'limit',case p.selected_plan when 'starter' then 750 when 'growth' then 2500 else 5000 end,'staffLimit',case p.selected_plan when 'starter' then 3 when 'growth' then 10 else 25 end,'premium',p.selected_plan<>'starter','period',to_char(started at time zone 'Africa/Cairo','YYYY-MM'),'resetsAt',finish);
end $$;

create or replace function public.ranna_guard_trial_intake() returns trigger language plpgsql set search_path='' as $$
declare p public.ranna_business_plans%rowtype; usage jsonb;
begin
  -- The workspace row is locked by ranna_commit, so concurrent admissions cannot overshoot.
  select * into strict p from public.ranna_business_plans where workspace_id=new.workspace_id for share;
  if new.action in ('ticket.create','guest.create','guest.join') then
    if p.access_mode='trial' and clock_timestamp()>=p.trial_ends_at then raise exception 'Business trial expired'; end if;
    usage:=public.ranna_plan_usage(new.workspace_id);
    if (usage->>'used')::bigint >= (usage->>'limit')::int then raise exception 'Monthly ticket limit reached'; end if;
  end if;
  if p.selected_plan='starter' and (new.action like 'employee.%' or new.action like 'shift.%' or new.action like 'rotation.%' or new.action like 'member.%' or new.action in ('loyalty.configure','promotion.configure','guest.member')) then raise exception 'Plan feature unavailable'; end if;
  return new;
end $$;

create function public.ranna_guard_staff_limit() returns trigger language plpgsql set search_path='' as $$
declare p public.ranna_business_plans%rowtype; maximum integer;
begin
  if new.role='display' and new.revoked_at is null then raise exception 'Display role retired'; end if;
  if new.role='owner' or new.revoked_at is not null then return new; end if;
  if tg_op='UPDATE' and old.revoked_at is null and old.workspace_id=new.workspace_id and old.role<>'owner' then return new; end if;
  select * into strict p from public.ranna_business_plans where workspace_id=new.workspace_id for update;
  maximum:=case p.selected_plan when 'starter' then 3 when 'growth' then 10 else 25 end;
  if (select count(*) from public.ranna_members where workspace_id=new.workspace_id and role<>'owner' and revoked_at is null and id<>new.id)>=maximum then raise exception 'Plan staff limit reached'; end if;
  return new;
end $$;
create trigger ranna_guard_staff_limit before insert or update on public.ranna_members for each row execute function public.ranna_guard_staff_limit();
revoke all on function public.ranna_plan_usage(uuid),public.ranna_guard_staff_limit() from public,anon,authenticated;
grant execute on function public.ranna_plan_usage(uuid),public.ranna_guard_staff_limit() to service_role;

create or replace function public.ranna_commit(wid uuid, expected_version bigint, next_data jsonb, rid uuid, actor_id text, action_name text, event jsonb default null)
returns boolean language plpgsql set search_path = '' as $$
declare current_version bigint; current_data jsonb; item jsonb; k text; ev jsonb; profile_entry jsonb; link_request public.ranna_loyalty_link_requests%rowtype;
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
      and (role in ('owner','admin') or (role in ('cashier','operator') and action_name in ('ticket.create','guest.create','guest.member','member.create','member.redeem','member.renew','member.link'))
        or (role in ('counter','operator') and action_name in ('ticket.status','guest.status','guest.start','guest.extend')))
  ) then raise exception 'Membership revoked or insufficient role'; end if;
  if action_name='member.link' then
    select r.* into link_request from public.ranna_loyalty_link_requests r
      join lateral jsonb_array_elements(next_data->'members') m on m.value->>'linkRequestId'=r.id::text
      where r.workspace_id=wid and r.status='pending' and m.value->>'id'=r.member_id and m.value->>'customerId'=r.customer_id::text and m.value->>'phone'=r.phone
      and exists(select 1 from public.ranna_customer_accounts a where a.id=r.customer_id and a.phone=r.phone)
      for update of r;
    if link_request.id is null then raise exception 'Link request changed or unverified'; end if;
    update public.ranna_loyalty_link_requests set status='approved',resolved_at=now(),resolved_by=actor_id::uuid,note=next_data #>> '{activities,0,textAr}' where id=link_request.id;
    update public.ranna_guest_profiles set customer_id=link_request.customer_id where workspace_id=wid and phone=link_request.phone;
  end if;
  if exists(select 1 from public.ranna_business_plans where workspace_id=wid and selected_plan='starter') and
    coalesce((next_data #>> '{business,loyalty}')::boolean,false) and not coalesce((current_data #>> '{business,loyalty}')::boolean,false)
    then raise exception 'Plan feature unavailable'; end if;
  update public.ranna_workspaces set data=next_data,version=version+1 where id=wid;
  insert into public.ranna_commands(workspace_id,request_id,actor,action) values(wid,rid,actor_id,action_name);
  if action_name='guest.join' then
    select value into profile_entry from jsonb_array_elements(next_data->'guests') where value->>'id'=rid::text;
  elsif action_name='ticket.details' then
    select value into profile_entry from jsonb_array_elements(next_data->'tickets') where value->>'id'=substring(actor_id from 8);
  end if;
  if profile_entry->>'phone' is not null then
    insert into public.ranna_guest_profiles(workspace_id,phone,name,car_model,plate)
    values(wid,profile_entry->>'phone',coalesce(profile_entry->>'guestName',profile_entry->>'name',''),coalesce(profile_entry->>'carModel',''),coalesce(profile_entry->>'plate',''))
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
