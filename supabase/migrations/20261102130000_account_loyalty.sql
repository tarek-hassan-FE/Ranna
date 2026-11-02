-- Account-only loyalty. A card belongs to a verified customer account; staff can no longer create
-- cards or link visits to them. Stamps are earned only at a staff handover, once per visit and once
-- per account per Cairo day; rewards are redeemed only inside the card owner's own active visit, and
-- only the owner can void a stamp. Existing balances and staff-approved legacy card claims are kept.
-- No new tables or browser grants.

create or replace function public.ranna_check_loyalty(previous jsonb, following jsonb, action_name text, actor_id text) returns void
language plpgsql set search_path='' as $$
declare n jsonb; o jsonb; entry jsonb; old_entry jsonb; k text; changed integer;
  today text := to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD');
  earliest text := to_char((now() - interval '5 minutes') at time zone 'Africa/Cairo','YYYY-MM-DD');
  latest text := to_char((now() + interval '5 minutes') at time zone 'Africa/Cairo','YYYY-MM-DD');
begin
  -- Cards are never removed by a command.
  if exists(select 1 from jsonb_array_elements(coalesce(previous->'members','[]')) p
    where not exists(select 1 from jsonb_array_elements(coalesce(following->'members','[]')) f where f.value->>'id'=p.value->>'id')) then
    raise exception 'Invalid loyalty change';
  end if;
  for n in select value from jsonb_array_elements(coalesce(following->'members','[]')) loop
    select value into o from jsonb_array_elements(coalesce(previous->'members','[]')) where value->>'id'=n->>'id';
    if o is null then
      if action_name<>'member.enroll' or n->>'customerId' is distinct from substring(actor_id from 10)
        or coalesce((n->>'stamps')::int,0)<>0 or coalesce((n->>'redeemed')::int,0)<>0 then
        raise exception 'Invalid loyalty change';
      end if;
      continue;
    end if;
    if o->>'customerId' is distinct from n->>'customerId' and action_name<>'member.link' then raise exception 'Invalid loyalty change'; end if;
    if (n->>'redeemed')::int is distinct from (o->>'redeemed')::int
      and not (action_name='visit.redeem' and (n->>'redeemed')::int=(o->>'redeemed')::int+1) then
      raise exception 'Invalid loyalty change';
    end if;
    if (n->>'stamps')::int>(o->>'stamps')::int then
      -- One stamp, for an account card, at the staff handover of a ticket linked to it, once per day.
      if action_name<>'ticket.status' or n->>'customerId' is null or (n->>'stamps')::int<>(o->>'stamps')::int+1
        or n->>'lastEarnedDay' is null or n->>'lastEarnedDay' is not distinct from o->>'lastEarnedDay'
        or n->>'lastEarnedDay' not between earliest and latest
        or (o->>'lastEarnedDay' is not null and o->>'lastEarnedDay' >= n->>'lastEarnedDay')
        or not exists(select 1 from jsonb_array_elements(following->'tickets') t
          where t.value->>'status'='collected' and t.value#>>'{loyaltyAward,memberId}'=n->>'id' and t.value#>>'{loyaltyAward,by}'=actor_id
            and exists(select 1 from jsonb_array_elements(previous->'tickets') p where p.value->>'id'=t.value->>'id' and p.value->>'status'<>'collected')) then
        raise exception 'Invalid loyalty change';
      end if;
    elsif (n->>'stamps')::int<(o->>'stamps')::int then
      if not (action_name='visit.redeem' and (n->>'redeemed')::int=(o->>'redeemed')::int+1
          and exists(select 1 from jsonb_array_elements(following->'tickets') t
            where t.value#>>'{loyaltyRedeem,memberId}'=n->>'id' and t.value#>>'{loyaltyRedeem,by}'=actor_id and t.value->>'status' in ('preparing','ready')))
        and not (action_name='loyalty.void' and (n->>'stamps')::int=(o->>'stamps')::int-1)
        and not (action_name='member.renew' and (n->>'stamps')::int=0) then
        raise exception 'Invalid loyalty change';
      end if;
    end if;
  end loop;
  -- Visits are linked to cards only by the verified customer, a staff-approved legacy claim,
  -- or by copying the waiting entry's card onto its service ticket.
  foreach k in array array['tickets','guests'] loop
    for entry in select value from jsonb_array_elements(coalesce(following->k,'[]')) loop
      select value into old_entry from jsonb_array_elements(coalesce(previous->k,'[]')) where value->>'id'=entry->>'id';
      if entry->>'memberId' is not null and entry->>'memberId' is distinct from old_entry->>'memberId' then
        if not (action_name in ('member.enroll','member.link') or (action_name in ('guest.join','ticket.details')
            and exists(select 1 from jsonb_array_elements(following->'members') m where m.value->>'id'=entry->>'memberId' and m.value->>'customerId' is not null))
          or (k='tickets' and entry->>'guestId' is not null and exists(select 1 from jsonb_array_elements(following->'guests') g
            where g.value->>'id'=entry->>'guestId' and g.value->>'memberId'=entry->>'memberId'))) then
          raise exception 'Invalid loyalty link';
        end if;
        if action_name='member.enroll' and not exists(select 1 from jsonb_array_elements(following->'members') m
          where m.value->>'id'=entry->>'memberId' and m.value->>'customerId'=substring(actor_id from 10)) then
          raise exception 'Invalid loyalty link';
        end if;
      end if;
      if k='tickets' then
        if (old_entry is null or old_entry->'loyaltyAward' is null) and entry->'loyaltyAward' is not null and action_name<>'ticket.status' then raise exception 'Invalid loyalty change'; end if;
        if old_entry->'loyaltyAward' is not null and (entry->'loyaltyAward')-array['voidedAt','voidedBy','voidReason'] is distinct from (old_entry->'loyaltyAward')-array['voidedAt','voidedBy','voidReason'] then raise exception 'Invalid loyalty change'; end if;
        if old_entry#>'{loyaltyAward,voidedAt}' is not null and entry->'loyaltyAward' is distinct from old_entry->'loyaltyAward' then raise exception 'Invalid loyalty change'; end if;
        if old_entry#>'{loyaltyAward,voidedAt}' is null and entry#>'{loyaltyAward,voidedAt}' is not null
          and (action_name<>'loyalty.void' or entry#>>'{loyaltyAward,voidedBy}' is distinct from actor_id) then raise exception 'Invalid loyalty change'; end if;
        if old_entry->'loyaltyRedeem' is not null and entry->'loyaltyRedeem' is distinct from old_entry->'loyaltyRedeem' then raise exception 'Invalid loyalty change'; end if;
        if (old_entry is null or old_entry->'loyaltyRedeem' is null) and entry->'loyaltyRedeem' is not null and action_name<>'visit.redeem' then raise exception 'Invalid loyalty change'; end if;
      end if;
    end loop;
  end loop;
  if action_name in ('visit.redeem','loyalty.void') then
    select count(*) into changed from jsonb_array_elements(following->'tickets') t
      join jsonb_array_elements(previous->'tickets') p on p.value->>'id'=t.value->>'id'
      where t.value->'loyaltyRedeem' is distinct from p.value->'loyaltyRedeem' or t.value->'loyaltyAward' is distinct from p.value->'loyaltyAward';
    if changed<>1 then raise exception 'Invalid loyalty change'; end if;
  end if;
end $$;

revoke all on function public.ranna_check_loyalty(jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.ranna_check_loyalty(jsonb,jsonb,text,text) to service_role;

create or replace function public.ranna_commit(wid uuid, expected_version bigint, next_data jsonb, rid uuid, actor_id text, action_name text, event jsonb default null)
returns boolean language plpgsql set search_path = '' as $$
declare current_version bigint; current_data jsonb; item jsonb; k text; ev jsonb; profile_entry jsonb; link_request public.ranna_loyalty_link_requests%rowtype; changed_guests integer := 0;
begin
  select version,data into current_version,current_data from public.ranna_workspaces where id=wid for update;
  if current_version is null then raise exception 'Workspace missing'; end if;
  if exists(select 1 from public.ranna_commands where workspace_id=wid and request_id=rid) then return false; end if;
  if current_version <> expected_version then return false; end if;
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
  if action_name='feature.toggle' or exists(select 1 from unnest(array['pickupEnabled','assignmentEnabled','returnEnabled','joinEnabled','loyalty']) f
      where current_data->'business'->f is distinct from next_data->'business'->f)
      or current_data #> '{business,promotion,enabled}' is distinct from next_data #> '{business,promotion,enabled}' then
    if not exists(select 1 from public.ranna_members where workspace_id=wid and user_id::text=actor_id and role='owner' and revoked_at is null)
      then raise exception 'Feature switches require owner'; end if;
  end if;
  if action_name='feature.toggle' and exists(select 1 from public.ranna_business_plans where workspace_id=wid and selected_plan='starter') and (
    (next_data #>> '{business,assignmentEnabled}'='true' and current_data #>> '{business,assignmentEnabled}'='false')
    or (next_data #>> '{business,promotion,enabled}'='true' and coalesce(current_data #>> '{business,promotion,enabled}','false')<>'true')) then raise exception 'Plan feature unavailable'; end if;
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
  perform public.ranna_check_vehicle_transition(current_data,next_data,action_name);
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

revoke all on function public.ranna_commit(uuid,bigint,jsonb,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.ranna_commit(uuid,bigint,jsonb,uuid,text,text,jsonb) to service_role;

