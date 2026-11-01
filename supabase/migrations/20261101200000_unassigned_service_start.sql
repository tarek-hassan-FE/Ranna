-- Starter workspaces keep a saved roster for later upgrades but start service without
-- assignment. An unassigned service ticket reserves no capacity, like an unassigned
-- waiting visit; assigned workers are still validated below.
create or replace function public.ranna_check_vehicle_transition(previous jsonb, following jsonb, action_name text) returns void
language plpgsql set search_path='' as $$
declare entry jsonb; old_entry jsonb; worker jsonb; first_id text;
begin
 if previous #>> '{business,type}' not in ('car_wash','car_detailing') then return; end if;
 if action_name='ticket.create' then raise exception 'Use unified vehicle check-in'; end if;
 if action_name='guest.reorder' then
  if exists(select 1 from jsonb_array_elements(previous->'guests') old
   left join lateral (select value from jsonb_array_elements(following->'guests') where value->>'id'=old->>'id') n on true
   where old->>'status'<>'waiting' and (n.value->>'queueOrder' is distinct from old->>'queueOrder' or n.value->>'status' is distinct from old->>'status')) then
   raise exception 'Only waiting visits can be reordered';
  end if;
 end if;
 for entry in select value from jsonb_array_elements(following->'guests') loop
  select value into old_entry from jsonb_array_elements(previous->'guests') where value->>'id'=entry->>'id';
  if (entry->>'status'='called' and old_entry->>'status'='waiting') or (entry->>'status'='in_service' and old_entry->>'status'='waiting') then
   select value->>'id' into first_id from jsonb_array_elements(previous->'guests')
    where value->>'status' in ('waiting','called') and (action_name<>'guest.status' or value->>'status'='waiting')
    order by case when value->>'status'='called' then 0 else 1 end, coalesce((value->>'queueOrder')::numeric,(value->>'number')::numeric),value->>'id' limit 1;
   if first_id is distinct from entry->>'id' then raise exception 'Follow queue order'; end if;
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
  if worker is null or worker->>'availability'<>'available'
   or (following #>> '{business,rotation,shiftId}' is not null and not coalesce(worker->'shiftIds','[]') ? (following #>> '{business,rotation,shiftId}'))
   or exists(select 1 from jsonb_array_elements(following->'tickets') t where t->>'status'='preparing' and t->>'employeeId'=entry->>'employeeId' and t->>'id'<>entry->>'id' and t->>'id' is distinct from entry->>'ticketId' and t->>'guestId' is distinct from entry->>'id')
   or exists(select 1 from jsonb_array_elements(following->'guests') g where g->>'status' in ('waiting','called','in_service') and g->>'employeeId'=entry->>'employeeId' and g->>'id'<>entry->>'id' and g->>'id' is distinct from entry->>'guestId' and g->>'ticketId' is distinct from entry->>'id')
   then raise exception 'Employee busy or unavailable'; end if;
 end loop;
end $$;
revoke all on function public.ranna_check_vehicle_transition(jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.ranna_check_vehicle_transition(jsonb,jsonb,text) to service_role;
