-- Named, workspace-scoped roles compose the existing server/SQL access groups.
create table public.ranna_roles (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 60),
 permissions text[] not null check(cardinality(permissions) between 1 and 3 and permissions <@ array['cashier','counter','admin']::text[]),
 unique(workspace_id,name)
);
alter table public.ranna_roles enable row level security;
revoke all on public.ranna_roles from public,anon,authenticated;
grant select,insert,update,delete on public.ranna_roles to service_role;
alter table public.ranna_members add column role_ids uuid[] not null default '{}';

create function public.ranna_seed_roles() returns trigger language plpgsql set search_path='' as $$
begin
 insert into public.ranna_roles(workspace_id,name,permissions) values
 (new.id,'Check-in',array['cashier']),(new.id,'Service team',array['counter']),(new.id,'Operations manager',array['admin']);
 return new;
end $$;
create trigger ranna_seed_roles after insert on public.ranna_workspaces for each row execute function public.ranna_seed_roles();
insert into public.ranna_roles(workspace_id,name,permissions)
 select w.id,v.name,v.permissions from public.ranna_workspaces w cross join (values
 ('Check-in',array['cashier']),('Service team',array['counter']),('Operations manager',array['admin'])) v(name,permissions);
update public.ranna_members m set role_ids=(select array_agg(r.id) from public.ranna_roles r where r.workspace_id=m.workspace_id and
 (r.permissions @> array[m.role] or m.role='operator' and r.permissions && array['cashier','counter'])) where m.role in ('cashier','counter','operator','admin');

-- Keep effective role synchronized inside the same transaction. Existing authorization
-- and commit-time membership checks continue to use this trusted derived column.
create function public.ranna_resolve_member_roles() returns trigger language plpgsql set search_path='' as $$
declare permissions text[];
begin
 if new.role='owner' then
  if cardinality(new.role_ids)>0 then raise exception 'Owner role cannot be reassigned'; end if;
  return new;
 end if;
 if cardinality(new.role_ids)=0 then
  if tg_op='UPDATE' and cardinality(old.role_ids)>0 then raise exception 'Choose at least one role'; end if;
  return new; -- Legacy server callers remain compatible.
 end if;
 perform 1 from public.ranna_workspaces where id=new.workspace_id for update;
 if cardinality(new.role_ids)>20 or exists(select 1 from unnest(new.role_ids) requested(role_id) where not exists(select 1 from public.ranna_roles r where r.id=requested.role_id and r.workspace_id=new.workspace_id)) then raise exception 'Invalid workspace role'; end if;
 select array_agg(distinct p) into permissions from public.ranna_roles r cross join lateral unnest(r.permissions) p where r.workspace_id=new.workspace_id and r.id=any(new.role_ids);
 new.role:=case when 'admin'=any(permissions) then 'admin' when permissions @> array['cashier','counter'] then 'operator' when 'cashier'=any(permissions) then 'cashier' else 'counter' end;
 return new;
end $$;
create trigger ranna_00_resolve_member_roles before insert or update on public.ranna_members for each row execute function public.ranna_resolve_member_roles();
create function public.ranna_guard_role_change() returns trigger language plpgsql set search_path='' as $$
begin
 perform 1 from public.ranna_workspaces where id=old.workspace_id for update;
 if tg_op='DELETE' then
  if exists(select 1 from public.ranna_members where workspace_id=old.workspace_id and old.id=any(role_ids)) then raise exception 'Role is assigned to team members'; end if;
  return old;
 end if;
 if new.workspace_id<>old.workspace_id or new.id<>old.id then raise exception 'Role workspace cannot change'; end if;
 return new;
end $$;
create trigger ranna_guard_role_change before update or delete on public.ranna_roles for each row execute function public.ranna_guard_role_change();
create function public.ranna_refresh_role_members() returns trigger language plpgsql set search_path='' as $$
begin
 update public.ranna_members set role_ids=role_ids where workspace_id=new.workspace_id and new.id=any(role_ids);
 return new;
end $$;
create trigger ranna_refresh_role_members after update of permissions on public.ranna_roles for each row execute function public.ranna_refresh_role_members();
revoke all on function public.ranna_seed_roles(),public.ranna_resolve_member_roles(),public.ranna_guard_role_change(),public.ranna_refresh_role_members() from public,anon,authenticated;
grant execute on function public.ranna_seed_roles(),public.ranna_resolve_member_roles(),public.ranna_guard_role_change(),public.ranna_refresh_role_members() to service_role;
