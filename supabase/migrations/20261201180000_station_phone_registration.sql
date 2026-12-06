-- Reception station phones register cars with the same flow as My shift.
-- 1. ranna_commit: a paired phone may also run guest.create (the server allows it only on
--    the reception station). Copied from 20261201010000_station_phones.sql.
-- 2. ranna_check_services: a live phone paired to reception may attach the guest's chosen
--    services, like reception staff. Copied from 20261127214100_pass_sale_eligibility.sql.
create or replace function public.ranna_commit(wid uuid, expected_version bigint, next_data jsonb, rid uuid, actor_id text, action_name text, event jsonb default null)
returns boolean language plpgsql set search_path = '' as $$
declare current_version bigint; current_data jsonb; item jsonb; k text; ev jsonb; profile_entry jsonb; link_request public.ranna_loyalty_link_requests%rowtype; changed_guests integer := 0; business_id uuid;
begin
  select version,data into current_version,current_data from public.ranna_workspaces where id=wid for update;
  if current_version is null then raise exception 'Workspace missing'; end if;
  business_id:=public.ranna_business_workspace(wid);
  if exists(select 1 from public.ranna_commands where workspace_id=wid and request_id=rid) then return false; end if;
  if current_version <> expected_version then return false; end if;
  perform public.ranna_check_services(current_data,next_data,action_name,actor_id,wid,rid);
  perform public.ranna_check_policy(current_data,next_data,action_name,actor_id,rid);
  -- Serialize entitlement reads with creator approval, preserving idempotent retries.
  perform 1 from public.ranna_business_plans where workspace_id=business_id for share;
  if exists(select 1 from public.ranna_business_plans where workspace_id=business_id and selected_plan='starter')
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
    if action_name not in ('alert.acknowledge','guest.status','ticket.details','guest.keys','policy.acknowledge') then raise exception 'Invalid customer action'; end if;
  elsif actor_id like 'device:%' then
    -- A paired station phone: only car moves, and only while its pairing is live.
    -- The server scopes each move to the phone's own station before it gets here; only a
    -- reception phone may register a car (checked again in ranna_check_services).
    if action_name not in ('station.advance','station.back','guest.start','ticket.status','guest.keysReceived','device.pair','guest.create')
      or coalesce((current_data #>> '{business,stations,enabled}')::boolean,false) is not true
      or not exists(select 1 from jsonb_array_elements(coalesce(current_data->'stationDevices','[]')) d
        where 'device:'||(d->>'id')=actor_id and not d ? 'revokedAt' and (d->>'expiresAt')::numeric > extract(epoch from now())*1000)
      then raise exception 'Station phone is not paired'; end if;
  elsif not exists (
    select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,business_id) and user_id::text=actor_id
      and (role='owner' or (role in ('cashier','counter','operator') and action_name='policy.acknowledge') or (role='admin' and action_name not in ('employee.link','loyalty.void')) or (role in ('cashier','operator') and action_name in ('ticket.create','guest.create','visit.redeem','member.renew','member.link','guest.keysReceived','visit.section'))
        or (role in ('counter','operator') and action_name in ('ticket.status','guest.status','guest.start','guest.extend','employee.status','guest.keysReceived','visit.redeem','station.advance','station.back','visit.section'))
        or (role in ('cashier','handover') and action_name='ticket.status'
          and current_data#>>'{business,type}' in ('car_wash','car_detailing')
          and exists(select 1 from public.ranna_roles r where r.workspace_id=business_id and r.id=any(m.role_ids)
            and r.permissions @> array['vehicle_handover'] for share of r)
          and public.ranna_is_vehicle_handover(current_data,next_data))
        -- A linked worker may change only their own availability.
        or (action_name='employee.status' and not exists(
          select 1 from jsonb_array_elements(next_data->'employees') n
          left join lateral (select value from jsonb_array_elements(current_data->'employees') where value->>'id'=n.value->>'id') o on true
          where o.value is distinct from n.value and (n.value->>'memberId' is distinct from m.id::text or (o.value - 'availability') is distinct from (n.value - 'availability')))
          and jsonb_array_length(coalesce(next_data->'employees','[]'))=jsonb_array_length(coalesce(current_data->'employees','[]')))
        or (action_name in ('guest.reorder','guest.cancelQr','employee.assign','employee.status') and (
          (role='operator' and cardinality(role_ids)=0) or exists(
            select 1 from public.ranna_roles r where r.workspace_id=business_id and r.id=any(role_ids)
             and r.permissions @> array[case when action_name in ('employee.assign','employee.status') then 'employee_assign' else 'queue_manage' end]))))
    for share of m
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
  if exists(select 1 from public.ranna_business_plans where workspace_id=business_id and selected_plan='starter') and
    coalesce((next_data #>> '{business,loyalty}')::boolean,false) and not coalesce((current_data #>> '{business,loyalty}')::boolean,false)
    then raise exception 'Plan feature unavailable'; end if;
  -- Switches belong to owners, including attempts through legacy commands.
  if action_name='feature.toggle' or action_name='promotions.configure' or exists(select 1 from unnest(array['pickupEnabled','assignmentEnabled','returnEnabled','joinEnabled','loyalty']) f
      where current_data->'business'->f is distinct from next_data->'business'->f)
      or current_data #> '{business,promotion,enabled}' is distinct from next_data #> '{business,promotion,enabled}'
      or current_data #> '{business,promotionsEnabled}' is distinct from next_data #> '{business,promotionsEnabled}'
      or current_data #> '{business,promotions}' is distinct from next_data #> '{business,promotions}' then
    if not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,business_id) and user_id::text=actor_id and role='owner' for share)
      then raise exception 'Feature switches require owner'; end if;
  end if;
  if action_name='feature.toggle' and exists(select 1 from public.ranna_business_plans where workspace_id=business_id and selected_plan='starter') and (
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
  if exists(select 1 from public.ranna_business_plans where workspace_id=business_id and selected_plan='starter') then
    perform public.ranna_check_vehicle_transition(jsonb_set(current_data,'{employees}','[]'::jsonb),jsonb_set(next_data,'{employees}','[]'::jsonb),action_name);
  else
    perform public.ranna_check_vehicle_transition(current_data,next_data,action_name);
  end if;
  perform public.ranna_check_loyalty(current_data,next_data,action_name,actor_id);
  if action_name in ('guest.reorder','guest.cancelQr','employee.assign','employee.status','guest.start','guest.keysReceived') then
    next_data=jsonb_set(next_data,'{activities,0,actor}',to_jsonb(actor_id));
  end if;
  perform public.ranna_apply_wash_pass(wid,current_data,next_data,action_name,actor_id);
  update public.ranna_workspaces set data=next_data,version=version+1 where id=wid;
  insert into public.ranna_commands(workspace_id,request_id,actor,action) values(wid,rid,actor_id,action_name);
  -- Validation loops use profile_entry; only actual intake updates the guest profile.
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

create or replace function public.ranna_check_services(previous jsonb, following jsonb, action_name text, actor_id text, wid uuid, rid uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare plan_id text; k text; entry jsonb; old_entry jsonb; source_entry jsonb; selection jsonb; line jsonb; catalog_item jsonb; amount bigint; seen text[];
begin
 select selected_plan into strict plan_id from public.ranna_business_plans where workspace_id=public.ranna_business_workspace(wid) for share;
 if previous #> '{business,services}' is distinct from following #> '{business,services}' then
   if plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
   if action_name not in ('services.configure','services.availability') or not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id and role='owner' for share)
     then raise exception 'Service catalog requires owner'; end if;
   if action_name='services.configure' and (wid<>public.ranna_business_workspace(wid)
     or following#>'{business,services,hiddenIds}' is not null) then raise exception 'Shared menu requires the primary branch'; end if;
   if action_name='services.availability' and (wid=public.ranna_business_workspace(wid)
     or ((previous#>'{business,services}')-array['revision','hiddenIds']) is distinct from ((following#>'{business,services}')-array['revision','hiddenIds'])
     or jsonb_typeof(following#>'{business,services,hiddenIds}') is distinct from 'array'
     or exists(select 1 from jsonb_array_elements_text(following#>'{business,services,hiddenIds}') hidden
       where not exists(select 1 from jsonb_array_elements(previous#>'{business,services,items}') i where i->>'id'=hidden)))
       then raise exception 'Invalid branch menu'; end if;
   if (following #>> '{business,services,revision}')::bigint<>coalesce((previous #>> '{business,services,revision}')::bigint,0)+1
     or jsonb_typeof(following #> '{business,services,items}')<>'array' or jsonb_array_length(following #> '{business,services,items}')>30 then raise exception 'Invalid service catalog'; end if;
 end if;
 if previous #> '{business,servicesEnabled}' is distinct from following #> '{business,servicesEnabled}' then
   if action_name<>'feature.toggle' or not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id and role='owner' for share)
     then raise exception 'Service switch requires owner'; end if;
   if following #>> '{business,servicesEnabled}'='true' and plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
 end if;
 if action_name='services.configure' and plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
 foreach k in array array['guests','tickets'] loop
   for entry in select value from jsonb_array_elements(following->k) loop
     select value into old_entry from jsonb_array_elements(previous->k) where value->>'id'=entry->>'id';
     if entry->'services' is not distinct from old_entry->'services' then continue; end if;
     -- A previously accepted waiting visit keeps its contract when service starts.
     if k='tickets' and old_entry is null and entry->>'guestId' is not null then
       select value into source_entry from jsonb_array_elements(previous->'guests') where value->>'id'=entry->>'guestId';
       if source_entry is not null and entry->'services' is not distinct from source_entry->'services' then continue; end if;
     end if;
     if old_entry->'services' is not null then raise exception 'Accepted services cannot change'; end if;
     if not ((k='guests' and old_entry is null and action_name='guest.join' and entry->>'id'=rid::text and actor_id like 'join:%')
       or (k='guests' and old_entry is null and action_name='guest.create' and entry->>'id'=rid::text and entry->>'status'='waiting'
         and previous#>>'{business,type}' in ('car_wash','car_detailing')
         and (exists(select 1 from public.ranna_members m
           where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id
             and role in ('owner','admin','cashier','operator') for share)
           -- A live phone paired to the reception station registers cars like reception staff.
           or exists(select 1 from jsonb_array_elements(coalesce(previous->'stationDevices','[]')) d
             where 'device:'||(d->>'id')=actor_id and d->>'station'='reception' and not d ? 'revokedAt'
               and (d->>'expiresAt')::numeric > extract(epoch from now())*1000)))
       or (k='tickets' and old_entry is not null and action_name='ticket.details' and actor_id='ticket:'||(entry->>'id') and old_entry->>'phone' is null and old_entry->>'status'='preparing')) then raise exception 'Invalid service selection action'; end if;
     if plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
     if previous #>> '{business,servicesEnabled}' is distinct from 'true' then raise exception 'Service packages unavailable'; end if;
     selection:=entry->'services';amount:=0;seen:=array[]::text[];
     if jsonb_typeof(selection->'items') is distinct from 'array' or jsonb_array_length(selection->'items')>30
       or selection->>'currency' is distinct from 'EGP' or jsonb_typeof(selection->'note') is distinct from 'string' or length(selection->>'note')>500 then raise exception 'Invalid service selection'; end if;
     for line in select value from jsonb_array_elements(selection->'items') loop
       select value into catalog_item from jsonb_array_elements(coalesce(previous #> '{business,services,items}','[]')) where value->>'id'=line->>'id' and value->>'active'='true'
         and not coalesce(previous#>'{business,services,hiddenIds}' ? (value->>'id'),false);
       if catalog_item is null or line is distinct from catalog_item-array['active','passEligible'] or (line->>'id')=any(seen) then raise exception 'Invalid service price or package'; end if;
       amount:=amount+(catalog_item->>'price')::bigint;seen:=array_append(seen,line->>'id');
     end loop;
     if (selection->>'total')::bigint is distinct from amount then raise exception 'Invalid service total'; end if;
   end loop;
 end loop;
end $$;
