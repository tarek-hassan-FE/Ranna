-- Private, payload-free invalidations. Authorization remains in the HTTP APIs.
-- realtime.send writes within the current transaction, so rolled-back changes
-- cannot wake clients. Realtime outages must not prevent operational commits.
create or replace function ranna_private.publish_invalidation()
returns trigger language plpgsql security invoker set search_path='' as $$
declare wid uuid; entry record; business_changed boolean;
begin
 if tg_table_name='ranna_workspaces' then
  wid:=new.id;
  if new.version is not distinct from old.version and new.data is not distinct from old.data then return null; end if;
  perform realtime.send('{}'::jsonb,'changed','ranna:'||wid::text,true);
  business_changed:=new.data->'business' is distinct from old.data->'business' or new.data->'members' is distinct from old.data->'members';
  -- Ticket capabilities receive only their own invalidation. Queue changes also
  -- invalidate guest ahead-count/estimate projections, without sending rows.
  for entry in
   select coalesce(n.item->>'id',o.item->>'id') id from
    jsonb_array_elements(coalesce(new.data->'tickets','[]'::jsonb)) n(item)
    full join jsonb_array_elements(coalesce(old.data->'tickets','[]'::jsonb)) o(item) on n.item->>'id'=o.item->>'id'
   where business_changed or n.item is distinct from o.item
  loop
   perform realtime.send('{}'::jsonb,'changed','ranna:'||wid::text||':ticket:'||entry.id,true);
  end loop;
  if business_changed or new.data->'guests' is distinct from old.data->'guests'
    or new.data->'employees' is distinct from old.data->'employees' or new.data->'tickets' is distinct from old.data->'tickets' then
   for entry in
    select distinct item->>'id' id from jsonb_array_elements(coalesce(new.data->'guests','[]'::jsonb)||coalesce(old.data->'guests','[]'::jsonb)) item
   loop
    perform realtime.send('{}'::jsonb,'changed','ranna:'||wid::text||':guest:'||entry.id,true);
   end loop;
  end if;
 else
  if tg_op='DELETE' then wid:=old.workspace_id;else wid:=new.workspace_id;end if;
  perform realtime.send('{}'::jsonb,'changed','ranna:'||wid::text||':access',true);
 end if;
 return null;
exception when others then
 -- Best effort only; the client has a slow recovery refresh. Never log rows.
 raise warning 'Ranna invalidation unavailable';
 return null;
end $$;
revoke all on function ranna_private.publish_invalidation() from public,anon,authenticated;
grant execute on function ranna_private.publish_invalidation() to service_role;
create trigger ranna_workspace_invalidation after update of data,version on public.ranna_workspaces
 for each row execute function ranna_private.publish_invalidation();
create trigger ranna_members_invalidation after insert or update or delete on public.ranna_members
 for each row execute function ranna_private.publish_invalidation();
create trigger ranna_roles_invalidation after insert or update or delete on public.ranna_roles
 for each row execute function ranna_private.publish_invalidation();
create trigger ranna_plan_invalidation after insert or update or delete on public.ranna_business_plans
 for each row execute function ranna_private.publish_invalidation();
