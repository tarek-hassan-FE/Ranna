-- Creator authorization is performed by the verified server route; no browser grants.
create table public.ranna_plan_pricing (
  id boolean primary key default true check(id),
  version integer not null default 0 check(version >= 0),
  starter_price integer not null check (starter_price between 1 and 1000000),
  growth_price integer not null check (growth_price between 1 and 1000000),
  business_price integer not null check (business_price between 1 and 1000000),
  starter_discount integer not null check (starter_discount between 0 and 100),
  growth_discount integer not null check (growth_discount between 0 and 100),
  business_discount integer not null check (business_discount between 0 and 100),
  annual_discount integer not null check (annual_discount between 0 and 100)
);
insert into public.ranna_plan_pricing values(true,0,799,1499,2499,0,0,0,10);
create table public.ranna_plan_pricing_history (
  version integer primary key,
  values jsonb not null,
  changed_at timestamptz not null default now(),
  changed_by uuid not null references auth.users(id)
);
alter table public.ranna_plan_pricing enable row level security;
alter table public.ranna_plan_pricing_history enable row level security;
revoke all on public.ranna_plan_pricing,public.ranna_plan_pricing_history from public,anon,authenticated;
grant select,update on public.ranna_plan_pricing to service_role;
grant select,insert on public.ranna_plan_pricing_history to service_role;
create function public.ranna_update_plan_pricing(expected_version integer, new_values jsonb, actor uuid)
returns jsonb language plpgsql set search_path='' as $$
declare current public.ranna_plan_pricing%rowtype;
begin
  if expected_version is null or actor is null or jsonb_typeof(new_values) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(new_values)) <> 7 then raise exception 'Invalid pricing'; end if;
  if jsonb_typeof(new_values->'starter_price') is distinct from 'number' or (new_values->>'starter_price')::numeric <> trunc((new_values->>'starter_price')::numeric) then raise exception 'Invalid pricing'; end if;
  if jsonb_typeof(new_values->'growth_price') is distinct from 'number' or (new_values->>'growth_price')::numeric <> trunc((new_values->>'growth_price')::numeric) then raise exception 'Invalid pricing'; end if;
  if jsonb_typeof(new_values->'business_price') is distinct from 'number' or (new_values->>'business_price')::numeric <> trunc((new_values->>'business_price')::numeric) then raise exception 'Invalid pricing'; end if;
  if jsonb_typeof(new_values->'starter_discount') is distinct from 'number' or (new_values->>'starter_discount')::numeric <> trunc((new_values->>'starter_discount')::numeric) then raise exception 'Invalid pricing'; end if;
  if jsonb_typeof(new_values->'growth_discount') is distinct from 'number' or (new_values->>'growth_discount')::numeric <> trunc((new_values->>'growth_discount')::numeric) then raise exception 'Invalid pricing'; end if;
  if jsonb_typeof(new_values->'business_discount') is distinct from 'number' or (new_values->>'business_discount')::numeric <> trunc((new_values->>'business_discount')::numeric) then raise exception 'Invalid pricing'; end if;
  if jsonb_typeof(new_values->'annual_discount') is distinct from 'number' or (new_values->>'annual_discount')::numeric <> trunc((new_values->>'annual_discount')::numeric) then raise exception 'Invalid pricing'; end if;
  select * into current from public.ranna_plan_pricing where id for update;
  -- Safe replay after a response is lost, without adding duplicate history.
  if current.version=expected_version+1 and to_jsonb(current)-'id'-'version'=new_values
    and exists(select 1 from public.ranna_plan_pricing_history h where h.version=current.version and h.changed_by=actor) then return jsonb_build_object('pricing',to_jsonb(current)-'id','change',(select to_jsonb(h) from public.ranna_plan_pricing_history h where h.version=current.version)); end if;
  if current.version<>expected_version then raise exception 'Pricing state changed'; end if;
  update public.ranna_plan_pricing set version=version+1,starter_price=(new_values->>'starter_price')::integer, growth_price=(new_values->>'growth_price')::integer, business_price=(new_values->>'business_price')::integer, starter_discount=(new_values->>'starter_discount')::integer, growth_discount=(new_values->>'growth_discount')::integer, business_discount=(new_values->>'business_discount')::integer, annual_discount=(new_values->>'annual_discount')::integer where id returning * into current;
  insert into public.ranna_plan_pricing_history(version,values,changed_by) values(current.version,to_jsonb(current)-'id'-'version',actor);
  return jsonb_build_object('pricing',to_jsonb(current)-'id','change',(select to_jsonb(h) from public.ranna_plan_pricing_history h where h.version=current.version));
end $$;
revoke all on function public.ranna_update_plan_pricing(integer,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.ranna_update_plan_pricing(integer,jsonb,uuid) to service_role;
