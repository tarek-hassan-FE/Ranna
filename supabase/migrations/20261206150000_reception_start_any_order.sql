-- Reception decides which waiting car starts service next.
-- ranna_check_vehicle_transition no longer requires waiting -> in_service to follow
-- queue order when station mode is off. Station sections keep their per-section line,
-- and calling a waiting car (waiting -> called) still follows queue order.
-- Body copied from 20261201010000_station_phones.sql; only the queue-order condition changed.
create or replace function public.ranna_check_vehicle_transition(previous jsonb, following jsonb, action_name text) returns void
language plpgsql set search_path='' as $$
declare entry jsonb; old_entry jsonb; worker jsonb; first_id text;
begin
 if previous #>> '{business,type}' not in ('car_wash','car_detailing') then return; end if;
 if action_name='ticket.create' and previous #>> '{business,pickupEnabled}'='false' then raise exception 'Direct pickup disabled'; end if;
 if action_name='employee.assign' and previous #>> '{business,assignmentEnabled}'='false' then raise exception 'Employee assignment disabled'; end if;
 if action_name='guest.reorder' then
  if exists(select 1 from jsonb_array_elements(previous->'guests') old
   left join lateral (select value from jsonb_array_elements(following->'guests') where value->>'id'=old->>'id') n on true
   where old->>'status'<>'waiting' and (n.value->>'queueOrder' is distinct from old->>'queueOrder' or n.value->>'status' is distinct from old->>'status')) then
   raise exception 'Only waiting visits can be reordered';
  end if;
 end if;
 for entry in select value from jsonb_array_elements(following->'guests') loop
  select value into old_entry from jsonb_array_elements(previous->'guests') where value->>'id'=entry->>'id';
  if old_entry is null and action_name='guest.join' then
    if entry ? 'keysHandedOver' and entry->>'status'<>'waiting' then raise exception 'Guest registration requires keys choice and staff start'; end if;
    if entry->>'keysHandedOver'='false' and previous #>> '{business,returnEnabled}'='false' then raise exception 'Keys must be handed over'; end if;
  end if;
  if entry->>'status'='called' and entry->>'keysHandedOver'='true' and old_entry->>'status'='waiting' then raise exception 'Keys already handed over'; end if;
  if entry->>'status'='in_service' and old_entry->>'status' in ('waiting','called') and entry->>'keysHandedOver'='false' then raise exception 'Guest must hand over keys'; end if;
  if (entry->>'status'='called' and old_entry->>'status'='waiting')
   or (entry->>'status'='in_service' and old_entry->>'status'='waiting'
    and coalesce((previous #>> '{business,stations,enabled}')::boolean,false)) then
   select value->>'id' into first_id from jsonb_array_elements(previous->'guests')
    where value->>'status' in ('waiting','called') and (action_name<>'guest.status' or value->>'status'='waiting')
     -- Station mode keeps one line per section (missing section = first section).
     and (coalesce((previous #>> '{business,stations,enabled}')::boolean,false) is not true
      or coalesce(value->>'sectionId',previous #>> '{business,stations,sections,0,id}') is not distinct from coalesce(entry->>'sectionId',previous #>> '{business,stations,sections,0,id}'))
    order by case when value->>'status'='called' then 0 else 1 end, coalesce((value->>'queueOrder')::numeric,(value->>'number')::numeric),value->>'id' limit 1;
   if first_id is distinct from entry->>'id' then raise exception 'Follow queue order'; end if;
  end if;
  -- A new visit may skip the waiting stage only when nobody is waiting or called.
  if old_entry is null and entry->>'status'='in_service' and (action_name<>'guest.join' or exists(
   select 1 from jsonb_array_elements(previous->'guests') g where g->>'status' in ('waiting','called'))) then
   raise exception 'Follow queue order';
  end if;
 end loop;
 -- Validate newly assigned/resumed service entries against current roster. Linked
 -- guest/ticket rows represent one reservation, never two employees' workloads.
 for entry in
  select value || jsonb_build_object('_kind','guest') from jsonb_array_elements(following->'guests') where value->>'status' in ('waiting','called')
  union all select value || jsonb_build_object('_kind','ticket') from jsonb_array_elements(following->'tickets') where value->>'status'='preparing'
 loop
  select value into old_entry from jsonb_array_elements(previous->case when entry->>'_kind'='guest' then 'guests' else 'tickets' end) where value->>'id'=entry->>'id';
  if entry->>'employeeId' is not distinct from old_entry->>'employeeId' and entry->>'status' is not distinct from old_entry->>'status' then continue; end if;
  if jsonb_array_length(coalesce(following->'employees','[]'))=0 then continue; end if;
  -- Unassigned visits and service tickets do not reserve capacity.
  if entry->>'employeeId' is null then continue; end if;
  select value into worker from jsonb_array_elements(following->'employees') where value->>'id'=entry->>'employeeId';
  if worker is null or worker->>'availability'<>'available' or worker ? 'archivedAt'
   or (following #>> '{business,rotation,shiftId}' is not null and jsonb_array_length(coalesce(worker->'shiftIds','[]'))>0
     and not coalesce(worker->'shiftIds','[]') ? (following #>> '{business,rotation,shiftId}'))
   or exists(select 1 from jsonb_array_elements(following->'tickets') t where t->>'status'='preparing' and t->>'employeeId'=entry->>'employeeId' and t->>'id'<>entry->>'id' and t->>'id' is distinct from entry->>'ticketId' and t->>'guestId' is distinct from entry->>'id')
   or exists(select 1 from jsonb_array_elements(following->'guests') g where g->>'status' in ('waiting','called','in_service') and g->>'employeeId'=entry->>'employeeId' and g->>'id'<>entry->>'id' and g->>'id' is distinct from entry->>'guestId' and g->>'ticketId' is distinct from entry->>'id')
   then raise exception 'Employee busy or unavailable'; end if;
 end loop;
end $$;

