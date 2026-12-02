-- Lets the owner hide shared-menu services at the primary branch too (for
-- example VIP-only services sold at another branch). The primary's hidden list
-- stays local: configure keeps it (pruned to existing services), and the branch
-- sync ignores availability-only changes so other branches keep their own lists.

create or replace function public.ranna_check_services(previous jsonb, following jsonb, action_name text, actor_id text, wid uuid, rid uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare plan_id text; k text; entry jsonb; old_entry jsonb; source_entry jsonb; selection jsonb; line jsonb; catalog_item jsonb; amount bigint; seen text[];
begin
 select selected_plan into strict plan_id from public.ranna_business_plans where workspace_id=public.ranna_business_workspace(wid) for share;
 if previous #> '{business,services}' is distinct from following #> '{business,services}' then
   if plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
   if action_name not in ('services.configure','services.availability') or not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id and role='owner' for share)
     then raise exception 'Service catalog requires owner'; end if;
   if action_name='services.configure' and wid<>public.ranna_business_workspace(wid) then raise exception 'Shared menu requires the primary branch'; end if;
   -- The primary keeps its own unavailable services across menu edits, minus removed ones.
   if action_name='services.configure' and following#>'{business,services,hiddenIds}' is distinct from (
     case when previous#>'{business,services,hiddenIds}' is null then null else
       coalesce((select jsonb_agg(h.value order by h.ord) from jsonb_array_elements(previous#>'{business,services,hiddenIds}') with ordinality h(value,ord)
         where exists(select 1 from jsonb_array_elements(following#>'{business,services,items}') i where i->'id'=h.value)),'[]'::jsonb) end)
     then raise exception 'Invalid branch menu'; end if;
   if action_name='services.availability' and (((previous#>'{business,services}')-array['revision','hiddenIds']) is distinct from ((following#>'{business,services}')-array['revision','hiddenIds'])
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

-- A shared menu update invalidates in-flight service selections in every branch
-- while retaining each branch's unavailable items. The primary's own hidden list
-- never reaches other branches, and hiding at the primary does not touch them.
create or replace function public.ranna_sync_branch_menu() returns trigger
language plpgsql security invoker set search_path='' as $$
declare menu jsonb:=new.data#>'{business,services}';
begin
  if new.business_workspace_id is not null then return null; end if;
  if new.data#>'{business,servicesEnabled}' is distinct from old.data#>'{business,servicesEnabled}' then
    update public.ranna_workspaces w set data=jsonb_set(w.data,'{business,servicesEnabled}',
      coalesce(new.data#>'{business,servicesEnabled}','false'::jsonb)),version=w.version+1
      where w.business_workspace_id=new.id and w.data#>'{business,servicesEnabled}' is distinct from new.data#>'{business,servicesEnabled}';
  end if;
  if menu is null or (menu-array['revision','hiddenIds']) is not distinct from ((old.data#>'{business,services}')-array['revision','hiddenIds']) then return null; end if;
  update public.ranna_workspaces w set data=jsonb_set(w.data,'{business,services}',
    (menu-'hiddenIds')||jsonb_build_object('revision',coalesce((w.data#>>'{business,services,revision}')::bigint,0)+1,
      'hiddenIds',coalesce((select jsonb_agg(h.value) from jsonb_array_elements(coalesce(w.data#>'{business,services,hiddenIds}','[]')) h
        where exists(select 1 from jsonb_array_elements(menu->'items') i where i->'id'=h.value)),'[]'))),
    version=w.version+1 where w.business_workspace_id=new.id;
  return null;
end $$;
revoke all on function public.ranna_sync_branch_menu() from public,anon,authenticated;
grant execute on function public.ranna_sync_branch_menu() to service_role;
