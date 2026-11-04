-- Scheduled offers moved from one enabled flag to a dated list plus a global
-- switch; the package guards must follow the new snapshot shape. The stored
-- legacy promotion stays covered because old snapshots can still carry it.
create or replace function public.ranna_guard_plan_snapshot() returns trigger
language plpgsql security invoker set search_path='' as $$
declare plan_id text; k text; entry jsonb; previous_entry jsonb; source_entry jsonb;
begin
  select selected_plan into strict plan_id from public.ranna_business_plans where workspace_id=new.id for share;
  if plan_id<>'starter' then return new; end if;
  if new.data->'members' is distinct from old.data->'members'
    or new.data->'employees' is distinct from old.data->'employees'
    or new.data->'shifts' is distinct from old.data->'shifts'
    or new.data #> '{business,rotation}' is distinct from old.data #> '{business,rotation}'
    or new.data #> '{business,program}' is distinct from old.data #> '{business,program}'
    or new.data #> '{business,loyaltyEnrollmentEnabled}' is distinct from old.data #> '{business,loyaltyEnrollmentEnabled}'
    or new.data #> '{business,promotions}' is distinct from old.data #> '{business,promotions}'
    or ((new.data #> '{business,promotion}') - 'enabled') is distinct from ((old.data #> '{business,promotion}') - 'enabled')
    then raise exception 'Plan feature unavailable'; end if;
  -- Pausing an already-saved feature is allowed. Re-enabling it is not, even
  -- where an old snapshot omitted the assignment switch (legacy default=true).
  foreach k in array array['loyalty','assignmentEnabled'] loop
    if new.data #>> array['business',k]='true' and new.data #> array['business',k] is distinct from old.data #> array['business',k]
      then raise exception 'Plan feature unavailable'; end if;
  end loop;
  if new.data #>> '{business,promotion,enabled}'='true' and new.data #> '{business,promotion,enabled}' is distinct from old.data #> '{business,promotion,enabled}'
    then raise exception 'Plan feature unavailable'; end if;
  if new.data #>> '{business,promotionsEnabled}'='true' and new.data #> '{business,promotionsEnabled}' is distinct from old.data #> '{business,promotionsEnabled}'
    then raise exception 'Plan feature unavailable'; end if;
  foreach k in array array['tickets','guests'] loop
    for entry in select value from jsonb_array_elements(new.data->k) loop
      select value into previous_entry from jsonb_array_elements(old.data->k) where value->>'id'=entry->>'id';
      -- A queued visit can become its linked service ticket after downgrade,
      -- preserving its existing card/assignment history without creating either.
      source_entry:=previous_entry;
      if k='tickets' and previous_entry is null and entry->>'guestId' is not null then
        select value into source_entry from jsonb_array_elements(old.data->'guests') where value->>'id'=entry->>'guestId';
      end if;
      if (entry->'memberId' is not null and entry->'memberId' is distinct from source_entry->'memberId')
        or (entry->'employeeId' is not null and entry->'employeeId' is distinct from source_entry->'employeeId')
        or entry->'assignments' is distinct from source_entry->'assignments'
        or entry->'loyaltyAward' is distinct from previous_entry->'loyaltyAward'
        or entry->'loyaltyRedeem' is distinct from previous_entry->'loyaltyRedeem'
        then raise exception 'Plan feature unavailable'; end if;
    end loop;
  end loop;
  return new;
end $$;

create or replace function public.ranna_guard_trial_intake() returns trigger
language plpgsql security invoker set search_path='' as $$
declare p public.ranna_business_plans%rowtype; usage jsonb;
begin
  select * into strict p from public.ranna_business_plans where workspace_id=new.workspace_id for share;
  if new.action in ('ticket.create','guest.create','guest.join') then
    if p.access_mode='trial' and clock_timestamp()>=p.trial_ends_at then raise exception 'Business trial expired'; end if;
    usage:=public.ranna_plan_usage(new.workspace_id);
    if (usage->>'used')::bigint >= (usage->>'limit')::int then raise exception 'Monthly ticket limit reached'; end if;
  end if;
  if p.selected_plan='starter' and (new.action like 'employee.%' or new.action like 'shift.%' or new.action like 'rotation.%' or new.action like 'member.%'
    or new.action in ('visit.redeem','loyalty.void','loyalty.configure','promotion.configure','promotions.configure','guest.member')) then raise exception 'Plan feature unavailable'; end if;
  return new;
end $$;

create or replace function public.ranna_commit(wid uuid, expected_version bigint, next_data jsonb, rid uuid, actor_id text, action_name text, event jsonb default null)
returns boolean language plpgsql set search_path = '' as $$
declare current_version bigint; current_data jsonb; item jsonb; k text; ev jsonb; profile_entry jsonb; link_request public.ranna_loyalty_link_requests%rowtype; changed_guests integer := 0;
begin
  select version,data into current_version,current_data from public.ranna_workspaces where id=wid for update;
  if current_version is null then raise exception 'Workspace missing'; end if;
  if exists(select 1 from public.ranna_commands where workspace_id=wid and request_id=rid) then return false; end if;
  if current_version <> expected_version then return false; end if;
  perform public.ranna_check_services(current_data,next_data,action_name,actor_id,wid,rid);
  -- Serialize entitlement reads with creator approval, preserving idempotent retries.
  perform 1 from public.ranna_business_plans where workspace_id=wid for share;
  if exists(select 1 from public.ranna_business_plans where workspace_id=wid and selected_plan='starter')
    and (action_name like 'employee.%' or action_name like 'shift.%' or action_name like 'rotation.%' or action_name like 'member.%'
      or action_name in ('visit.redeem','loyalty.void','loyalty.configure','promotion.configure','promotions.configure','guest.member'))
    then raise exception 'Plan feature unavailable'; end if;
  if actor_id like 'join:%' then
    if action_name <> 'guest.join' or actor_id <> 'join:' || wid::text || ':' || coalesce(current_data #>> '{business,joinVersion}','0')
      or coalesce((current_data #>> '{business,joinEnabled}')::boolean,false) is not true
      or coalesce((current_data #>> '{business,configured}')::boolean,false) is not true
      then raise exception 'Online check-in unavailable'; end if;
    if (select count(*) from public.ranna_commands where workspace_id=wid and action='guest.join' and created_at>now()-interval '1 minute') >= 10
      or (select count(*) from public.ranna_commands where workspace_id=wid and action='guest.join' and created_at>now()-interval '1 hour') >= 100
      then raise exception 'Check-in rate limit reached'; end if;
  elsif actor_id = 'system:queue' then
    if action_name <> 'queue.expire' then raise exception 'Invalid system action'; end if;
  elsif actor_id like 'customer:%' then
    if action_name <> 'member.enroll' or not exists(select 1 from public.ranna_customer_accounts where id::text=substring(actor_id from 10)) then raise exception 'Verified customer account required'; end if;
  elsif actor_id like 'ticket:%' then
    if action_name not in ('alert.acknowledge','guest.status','ticket.details','guest.keys') then raise exception 'Invalid customer action'; end if;
  elsif not exists (
    select 1 from public.ranna_members m where workspace_id=wid and user_id::text=actor_id and revoked_at is null
      and (role='owner' or (role='admin' and action_name not in ('employee.link','loyalty.void')) or (role in ('cashier','operator') and action_name in ('ticket.create','guest.create','visit.redeem','member.renew','member.link','guest.keysReceived'))
        or (role in ('counter','operator') and action_name in ('ticket.status','guest.status','guest.start','guest.extend','employee.status','guest.keysReceived','visit.redeem'))
        -- A linked worker may change only their own availability.
        or (action_name='employee.status' and not exists(
          select 1 from jsonb_array_elements(next_data->'employees') n
          left join lateral (select value from jsonb_array_elements(current_data->'employees') where value->>'id'=n.value->>'id') o on true
          where o.value is distinct from n.value and (n.value->>'memberId' is distinct from m.id::text or (o.value - 'availability') is distinct from (n.value - 'availability')))
          and jsonb_array_length(coalesce(next_data->'employees','[]'))=jsonb_array_length(coalesce(current_data->'employees','[]')))
        or (action_name in ('guest.reorder','guest.cancelQr','employee.assign','employee.status') and (
          (role='operator' and cardinality(role_ids)=0) or exists(
            select 1 from public.ranna_roles r where r.workspace_id=wid and r.id=any(role_ids)
             and r.permissions @> array[case when action_name in ('employee.assign','employee.status') then 'employee_assign' else 'queue_manage' end]))))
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
  -- Switches belong to owners, including attempts through legacy commands.
  if action_name='feature.toggle' or action_name='promotions.configure' or exists(select 1 from unnest(array['pickupEnabled','assignmentEnabled','returnEnabled','joinEnabled','loyalty']) f
      where current_data->'business'->f is distinct from next_data->'business'->f)
      or current_data #> '{business,promotion,enabled}' is distinct from next_data #> '{business,promotion,enabled}'
      or current_data #> '{business,promotionsEnabled}' is distinct from next_data #> '{business,promotionsEnabled}'
      or current_data #> '{business,promotions}' is distinct from next_data #> '{business,promotions}' then
    if not exists(select 1 from public.ranna_members where workspace_id=wid and user_id::text=actor_id and role='owner' and revoked_at is null)
      then raise exception 'Feature switches require owner'; end if;
  end if;
  if action_name='feature.toggle' and exists(select 1 from public.ranna_business_plans where workspace_id=wid and selected_plan='starter') and (
    (next_data #>> '{business,assignmentEnabled}'='true' and current_data #>> '{business,assignmentEnabled}'='false')
    or (next_data #>> '{business,promotion,enabled}'='true' and coalesce(current_data #>> '{business,promotion,enabled}','false')<>'true')
    or (next_data #>> '{business,promotionsEnabled}'='true' and coalesce(current_data #>> '{business,promotionsEnabled}','false')<>'true')) then raise exception 'Plan feature unavailable'; end if;
  if action_name='guest.keys' then
    if actor_id not like 'ticket:%' then raise exception 'Invalid customer action'; end if;
    if (current_data - array['guests','activities','requests']) is distinct from (next_data - array['guests','activities','requests'])
      or jsonb_array_length(current_data->'guests')<>jsonb_array_length(next_data->'guests')
      or not exists(select 1 from jsonb_array_elements(current_data->'guests') g where g->>'id'=substring(actor_id from 8) and g->>'status' in ('waiting','called'))
      then raise exception 'Invalid keys update'; end if;
    for item in select value from jsonb_array_elements(next_data->'guests') loop
      select value into profile_entry from jsonb_array_elements(current_data->'guests') where value->>'id'=item->>'id';
      if item->>'id'<>substring(actor_id from 8) then
        if item is distinct from profile_entry then raise exception 'Invalid keys scope'; end if;
      else
        if profile_entry->>'keysHandedOver'='true' or (profile_entry->>'keysHandedOver' is not null and item->>'keysHandedOver'<>'true')
          or coalesce(item->>'keysHandedOver','missing') not in ('true','false')
          or (item - array['keysHandedOver','keysUpdatedAt','calledAt','acknowledgedAt','deadlineAt','skipMode']) is distinct from
             (profile_entry - array['keysHandedOver','keysUpdatedAt','calledAt','acknowledgedAt','deadlineAt','skipMode'])
          then raise exception 'Invalid keys update'; end if;
      end if;
    end loop;
  end if;
  if action_name='guest.keysReceived' then
    if coalesce(current_data #>> '{business,type}','generic') not in ('car_wash','car_detailing')
      or (current_data - array['guests','activities','requests']) is distinct from (next_data - array['guests','activities','requests'])
      or (select jsonb_agg(value->'id') from jsonb_array_elements(current_data->'guests')) is distinct from
         (select jsonb_agg(value->'id') from jsonb_array_elements(next_data->'guests')) then
      raise exception 'Invalid staff keys update';
    end if;
    for item in select value from jsonb_array_elements(next_data->'guests') loop
      select value into profile_entry from jsonb_array_elements(current_data->'guests') where value->>'id'=item->>'id';
      if profile_entry is null then raise exception 'Invalid staff keys scope'; end if;
      if item is distinct from profile_entry then
        changed_guests := changed_guests + 1;
        if profile_entry->>'status' not in ('waiting','called') or profile_entry->>'keysHandedOver'='true'
          or item->>'keysHandedOver' is distinct from 'true' or item->>'keysReceivedBy' is distinct from actor_id
          or jsonb_typeof(item->'keysUpdatedAt') is distinct from 'number'
          or item ?| array['calledAt','acknowledgedAt','deadlineAt','skipMode']
          or (item - array['keysHandedOver','keysUpdatedAt','keysReceivedBy','calledAt','acknowledgedAt','deadlineAt','skipMode']) is distinct from
             (profile_entry - array['keysHandedOver','keysUpdatedAt','keysReceivedBy','calledAt','acknowledgedAt','deadlineAt','skipMode']) then
          raise exception 'Invalid staff keys update';
        end if;
      end if;
    end loop;
    if changed_guests<>1 then raise exception 'Invalid staff keys scope'; end if;
  end if;
  -- A saved reservation may finish after a downgrade even if its employee is
  -- now off duty. The snapshot guard below still rejects new assignments/history.
  -- Premium plans retain the complete roster/capacity validation.
  if exists(select 1 from public.ranna_business_plans where workspace_id=wid and selected_plan='starter') then
    perform public.ranna_check_vehicle_transition(jsonb_set(current_data,'{employees}','[]'::jsonb),jsonb_set(next_data,'{employees}','[]'::jsonb),action_name);
  else
    perform public.ranna_check_vehicle_transition(current_data,next_data,action_name);
  end if;
  perform public.ranna_check_loyalty(current_data,next_data,action_name,actor_id);
  if action_name in ('guest.reorder','guest.cancelQr','employee.assign','employee.status','guest.start','guest.keysReceived') then
    next_data=jsonb_set(next_data,'{activities,0,actor}',to_jsonb(actor_id));
  end if;
  update public.ranna_workspaces set data=next_data,version=version+1 where id=wid;
  -- Staff check-ins count when created; entrance-QR visits count when service first starts,
  -- including a join that starts service immediately.
  insert into public.ranna_commands(workspace_id,request_id,actor,action,billed) values(wid,rid,actor_id,action_name,
    action_name in ('ticket.create','guest.create') or (action_name in ('guest.start','guest.join') and exists(
      select 1 from jsonb_array_elements(next_data->'guests') n where n.value->>'source'='qr' and n.value ? 'billedAt'
       and not exists(select 1 from jsonb_array_elements(current_data->'guests') o where o.value->>'id'=n.value->>'id' and o.value ? 'billedAt'))));
  -- Validation loops use profile_entry; only actual intake may count a visit.
  profile_entry := null;
  if action_name='guest.join' then
    select value into profile_entry from jsonb_array_elements(next_data->'guests') where value->>'id'=rid::text;
  elsif action_name='guest.create' then
    select n.value into profile_entry from jsonb_array_elements(next_data->'guests') n where not exists(select 1 from jsonb_array_elements(current_data->'guests') o where o.value->>'id'=n.value->>'id') limit 1;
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
