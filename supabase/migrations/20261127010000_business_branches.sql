-- The existing workspace remains the business's primary branch. Its UUID also
-- remains the key for the business plan, team, and existing signed links.
alter table public.ranna_workspaces
  drop constraint ranna_workspaces_id_fkey,
  add column business_workspace_id uuid references public.ranna_workspaces(id),
  add column owner_user_id uuid generated always as
    (case when business_workspace_id is null then id else null end) stored references auth.users(id),
  add constraint ranna_workspaces_distinct_business check (business_workspace_id is distinct from id);
create index ranna_workspaces_business on public.ranna_workspaces(business_workspace_id)
  where business_workspace_id is not null;

-- NULL preserves the original single-branch scope for existing team members.
-- Owners always have access to the branches within their own business.
alter table public.ranna_members add column branch_ids uuid[];

create function public.ranna_business_workspace(wid uuid) returns uuid
language sql stable security invoker set search_path='' as $$
  select coalesce(w.business_workspace_id,w.id) from public.ranna_workspaces w where w.id=wid
$$;

create function public.ranna_has_branch(member public.ranna_members, wid uuid, business_id uuid)
returns boolean language sql immutable security invoker set search_path='' as $$
  select member.workspace_id=business_id
    and member.revoked_at is null
    and (member.role='owner' or wid=any(coalesce(member.branch_ids,array[business_id])))
$$;

create function public.ranna_create_branch(bid uuid, wid uuid, actor uuid, location text, map_url text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare original jsonb; details jsonb;
begin
  select data into strict original from public.ranna_workspaces
    where id=bid and business_workspace_id is null for update;
  if not exists(select 1 from public.ranna_members m where m.workspace_id=bid
    and m.user_id=actor and m.role='owner' and m.revoked_at is null for share)
    then raise exception 'Owner access required'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled for share)
    then raise exception 'Business access disabled'; end if;
  if original#>>'{business,configured}' is distinct from 'true'
    or coalesce(original#>>'{business,type}','generic') not in ('car_wash','car_detailing')
    then raise exception 'Set up a vehicle business first'; end if;
  if exists(select 1 from public.ranna_workspaces where id=wid and business_workspace_id=bid)
    then return wid; end if;
  if length(trim(location)) not between 1 and 70 then raise exception 'Invalid branch location'; end if;
  if exists(select 1 from public.ranna_workspaces where (id=bid or business_workspace_id=bid)
    and lower(data#>>'{business,branch}')=lower(trim(location))) then raise exception 'Branch already exists'; end if;
  details := jsonb_build_object('type',original#>>'{business,type}','name',original#>>'{business,name}',
    'nameAr',coalesce(original#>>'{business,nameAr}',''),'branch',trim(location),
    'mapUrl',coalesce(map_url,''),'pickup',coalesce(original#>>'{business,pickup}',''),
    'phone',coalesce(original#>>'{business,phone}',''),
    'configured',true,'waitlist',true,'joinEnabled',true,'loyalty',false,'target',8);
  if original#>'{business,services}' is not null then
    details:=details||jsonb_build_object('services',(original#>'{business,services}')-'hiddenIds',
      'servicesEnabled',coalesce((original#>>'{business,servicesEnabled}')::boolean,false));
  end if;
  if original#>'{business,placePolicy}' is not null then details:=details||jsonb_build_object('placePolicy',original#>'{business,placePolicy}'); end if;
  insert into public.ranna_workspaces(id,business_workspace_id,data)
  values(wid,bid,jsonb_build_object('business',details,'tickets','[]'::jsonb,'guests','[]'::jsonb,
    'members','[]'::jsonb,'activities','[]'::jsonb,'nextTicket',1,'nextGuest',1,'requests','[]'::jsonb));
  return wid;
end $$;

create function public.ranna_save_branch_staff(bid uuid, actor uuid, staff_email text, roles uuid[], branches uuid[])
returns uuid language plpgsql security invoker set search_path='' as $$
declare existing public.ranna_members%rowtype; saved uuid; scoped_branches uuid[];
begin
  perform 1 from public.ranna_workspaces where id=bid and business_workspace_id is null for update;
  if not exists(select 1 from public.ranna_members m where m.workspace_id=bid
    and m.user_id=actor and m.role='owner' and m.revoked_at is null for share)
    then raise exception 'Owner access required'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled)
    then raise exception 'Business access disabled'; end if;
  select * into existing from public.ranna_members where email=staff_email for update;
  if existing.id is not null and (existing.workspace_id<>bid or existing.role='owner')
    then raise exception 'Email cannot be assigned'; end if;
  scoped_branches:=coalesce(branches,existing.branch_ids,array[bid]);
  if cardinality(scoped_branches)=0 or
    (select count(*) from public.ranna_workspaces where id=any(scoped_branches) and (id=bid or business_workspace_id=bid))
      <>cardinality(scoped_branches) then raise exception 'Choose valid branches'; end if;
  if existing.id is null then
    insert into public.ranna_members(workspace_id,email,role,role_ids,branch_ids)
    values(bid,staff_email,'cashier',roles,scoped_branches) returning id into saved;
  else
    update public.ranna_members set role_ids=roles,branch_ids=scoped_branches,revoked_at=null
      where id=existing.id returning id into saved;
  end if;
  return saved;
end $$;

-- Membership writes follow the same lock order as primary-branch commands.
create function public.ranna_update_branch_membership(bid uuid, mid uuid, actor uuid, member_email text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.ranna_workspaces where id=bid and business_workspace_id is null for update;
  if member_email is not null then
    update public.ranna_members set user_id=actor
      where workspace_id=bid and id=mid and email=member_email and revoked_at is null and (user_id is null or user_id=actor);
  else
    if not exists(select 1 from public.ranna_members m where m.workspace_id=bid
      and m.user_id=actor and m.role='owner' and m.revoked_at is null for share)
      then raise exception 'Owner access required'; end if;
    update public.ranna_members set revoked_at=coalesce(revoked_at,now())
      where workspace_id=bid and id=mid and role<>'owner';
  end if;
  return found;
end $$;
revoke all on function public.ranna_update_branch_membership(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ranna_update_branch_membership(uuid,uuid,uuid,text) to service_role;

revoke all on function public.ranna_business_workspace(uuid),public.ranna_has_branch(public.ranna_members,uuid,uuid),
  public.ranna_create_branch(uuid,uuid,uuid,text,text),public.ranna_save_branch_staff(uuid,uuid,text,uuid[],uuid[])
  from public,anon,authenticated;
grant execute on function public.ranna_business_workspace(uuid),public.ranna_has_branch(public.ranna_members,uuid,uuid),
  public.ranna_create_branch(uuid,uuid,uuid,text,text),public.ranna_save_branch_staff(uuid,uuid,text,uuid[],uuid[])
  to service_role;



create or replace function public.ranna_start_business_trial() returns trigger
language plpgsql set search_path='' as $$
declare started timestamptz := clock_timestamp();
begin
  if new.business_workspace_id is not null then return new; end if;
  insert into public.ranna_business_plans(workspace_id,access_mode,trial_started_at,trial_ends_at)
    values(new.id,'trial',started,started+interval '168 hours');
  return new;
end $$;

create or replace function public.ranna_seed_roles() returns trigger language plpgsql set search_path='' as $$
begin
  if new.business_workspace_id is not null then return new; end if;
 insert into public.ranna_roles(workspace_id,name,permissions) values
 (new.id,'Check-in',array['cashier']),(new.id,'Service team',array['counter']),(new.id,'Operations manager',array['admin']);
 return new;
end $$;

create or replace function public.ranna_plan_usage(wid uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare plan_id text;
begin
  select selected_plan into strict plan_id from public.ranna_business_plans where workspace_id=public.ranna_business_workspace(wid);
  return jsonb_build_object('selected_plan',plan_id,'staffLimit',case plan_id when 'starter' then 3 when 'growth' then 10 else 25 end);
end $$;

create or replace function public.ranna_guard_trial_intake() returns trigger
language plpgsql security invoker set search_path='' as $$
declare p public.ranna_business_plans%rowtype;
begin
  select * into strict p from public.ranna_business_plans where workspace_id=public.ranna_business_workspace(new.workspace_id) for share;
  if new.action in ('ticket.create','guest.create','guest.join') then
    if p.access_mode='trial' and clock_timestamp()>=p.trial_ends_at then raise exception 'Business trial expired'; end if;
  end if;
  if p.selected_plan='starter' and (new.action like 'employee.%' or new.action like 'shift.%' or new.action like 'rotation.%' or new.action like 'member.%'
    or new.action in ('visit.redeem','loyalty.void','loyalty.configure','promotion.configure','promotions.configure','guest.member')) then raise exception 'Plan feature unavailable'; end if;
  return new;
end $$;

create or replace function public.ranna_guard_plan_snapshot() returns trigger
language plpgsql security invoker set search_path='' as $$
declare plan_id text; k text; entry jsonb; previous_entry jsonb; source_entry jsonb;
begin
  select selected_plan into strict plan_id from public.ranna_business_plans where workspace_id=coalesce(new.business_workspace_id,new.id) for share;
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
       or (k='tickets' and old_entry is not null and action_name='ticket.details' and actor_id='ticket:'||(entry->>'id') and old_entry->>'phone' is null and old_entry->>'status'='preparing')) then raise exception 'Invalid service selection action'; end if;
     if plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
     if previous #>> '{business,servicesEnabled}' is distinct from 'true' then raise exception 'Service packages unavailable'; end if;
     selection:=entry->'services';amount:=0;seen:=array[]::text[];
     if jsonb_typeof(selection->'items') is distinct from 'array' or jsonb_array_length(selection->'items')>30
       or selection->>'currency' is distinct from 'EGP' or jsonb_typeof(selection->'note') is distinct from 'string' or length(selection->>'note')>500 then raise exception 'Invalid service selection'; end if;
     for line in select value from jsonb_array_elements(selection->'items') loop
       select value into catalog_item from jsonb_array_elements(coalesce(previous #> '{business,services,items}','[]')) where value->>'id'=line->>'id' and value->>'active'='true'
         and not coalesce(previous#>'{business,services,hiddenIds}' ? (value->>'id'),false);
       if catalog_item is null or line is distinct from catalog_item-'active' or (line->>'id')=any(seen) then raise exception 'Invalid service price or package'; end if;
       amount:=amount+(catalog_item->>'price')::bigint;seen:=array_append(seen,line->>'id');
     end loop;
     if (selection->>'total')::bigint is distinct from amount then raise exception 'Invalid service total'; end if;
   end loop;
 end loop;
end $$;

create table public.ranna_place_policies (
  id uuid primary key,
  business_id uuid not null references public.ranna_workspaces(id),
  arabic text not null check(length(arabic) between 1 and 4000),
  english text not null check(length(english)<=4000),
  assisted boolean not null,
  published_by uuid not null references auth.users(id),
  published_at timestamptz not null default now()
);
alter table public.ranna_place_policies enable row level security;
revoke all on public.ranna_place_policies from public,anon,authenticated;
grant select,insert on public.ranna_place_policies to service_role;

create function public.ranna_publish_policy(bid uuid, actor uuid, arabic text, english text, assisted boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare current_policy jsonb; next_policy jsonb; version_id uuid;
begin
  select data#>'{business,placePolicy}' into strict current_policy from public.ranna_workspaces
    where id=bid and business_workspace_id is null for update;
  if not exists(select 1 from public.ranna_members m where m.workspace_id=bid
    and m.user_id=actor and m.role='owner' and m.revoked_at is null for share)
    then raise exception 'Owner access required'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled for share)
    then raise exception 'Business access disabled'; end if;
  next_policy:=jsonb_build_object('ar',trim(arabic),'en',trim(english),'assisted',assisted);
  if current_policy-'version'=next_policy then return current_policy; end if;
  version_id:=gen_random_uuid();
  insert into public.ranna_place_policies(id,business_id,arabic,english,assisted,published_by)
    values(version_id,bid,trim(arabic),trim(english),assisted,actor);
  next_policy:=next_policy||jsonb_build_object('version',version_id);
  update public.ranna_workspaces set data=jsonb_set(data,'{business,placePolicy}',next_policy),version=version+1
    where id=bid or business_workspace_id=bid;
  return next_policy;
end $$;
revoke all on function public.ranna_publish_policy(uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.ranna_publish_policy(uuid,uuid,text,text,boolean) to service_role;

-- The compare-and-swap serializes acceptance with a policy publication. Receipts
-- are part of the visit and follow it into the terminal archive.
create function public.ranna_check_policy(previous jsonb, following jsonb, action_name text, actor_id text, rid uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare policy jsonb:=previous#>'{business,placePolicy}'; k text; item jsonb; old_item jsonb; receipt jsonb;
        check_receipt boolean; changes integer:=0;
begin
  if policy is distinct from following#>'{business,placePolicy}' then raise exception 'Publish policy through settings'; end if;
  foreach k in array array['guests','tickets'] loop
    for item in select value from jsonb_array_elements(following->k) loop
      select value into old_item from jsonb_array_elements(previous->k) where value->>'id'=item->>'id';
      receipt:=item->'policyReceipt';
      check_receipt:=false;
      if old_item is null then
        if ((k='guests' and action_name in ('guest.create','guest.join'))
          or (k='tickets' and action_name='ticket.create')) and policy is not null
          and previous#>>'{business,type}' in ('car_wash','car_detailing') then
          if item->>'policyRequired' is distinct from 'true' then raise exception 'Policy acknowledgement required'; end if;
          check_receipt:=action_name='guest.join';
          if not check_receipt and receipt is not null then raise exception 'Record policy acknowledgement separately'; end if;
        elsif item ?| array['policyRequired','policyReceipt'] then
          raise exception 'Invalid policy scope';
        end if;
      else
        if old_item->'policyRequired' is distinct from item->'policyRequired' then raise exception 'Invalid policy requirement'; end if;
        if old_item->'policyReceipt' is distinct from receipt then
          if old_item->'policyReceipt' is not null or action_name<>'policy.acknowledge'
            or old_item->>'policyRequired' is distinct from 'true'
            or old_item->>'status' not in ('waiting','called','preparing')
            or (old_item-'policyReceipt') is distinct from (item-'policyReceipt') then raise exception 'Invalid policy acknowledgement'; end if;
          check_receipt:=true;
          changes:=changes+1;
        end if;
        if old_item->>'policyRequired'='true' and receipt is null and old_item->>'status' is distinct from item->>'status'
          and item->>'status' in ('in_service','ready','collected','completed') then raise exception 'Policy acknowledgement required'; end if;
      end if;
      if check_receipt then
        if policy is null or receipt->>'version' is distinct from policy->>'version'
          or ((receipt->>'language'='en' and policy->>'en'<>'') or receipt->>'language'='ar') is not true
          or jsonb_typeof(receipt->'at') is distinct from 'number' then raise exception 'Current policy acknowledgement required'; end if;
        if actor_id like 'join:%' then
          if (item->>'id')::uuid<>rid or receipt->>'source' is distinct from 'guest' or receipt ? 'by'
            then raise exception 'Invalid policy acknowledgement'; end if;
        elsif actor_id like 'ticket:%' then
          if actor_id <> 'ticket:'||(item->>'id') or receipt->>'source' is distinct from 'guest' or receipt ? 'by'
            then raise exception 'Invalid policy acknowledgement'; end if;
        elsif policy->>'assisted' is distinct from 'true' or receipt->>'source' is distinct from 'staff'
          or receipt->>'by' is distinct from actor_id then raise exception 'Invalid staff policy acknowledgement';
        end if;
      end if;
    end loop;
  end loop;
  if action_name='policy.acknowledge' and changes<>1 then raise exception 'Invalid policy acknowledgement'; end if;
end $$;
revoke all on function public.ranna_check_policy(jsonb,jsonb,text,text,uuid) from public,anon,authenticated;
grant execute on function public.ranna_check_policy(jsonb,jsonb,text,text,uuid) to service_role;

-- A paid period holds a single vehicle and one covered menu item. A reservation
-- and its corresponding workspace transition commit in the same transaction.
create table public.ranna_wash_periods (
  id uuid primary key,
  business_id uuid not null references public.ranna_workspaces(id),
  sold_at_branch uuid not null references public.ranna_workspaces(id),
  sold_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  phone text not null check(phone ~ '^\+[1-9][0-9]{7,14}$'),
  plate text not null check(length(plate) between 1 and 24),
  service_id uuid not null,
  service_title text not null,
  quantity integer not null check(quantity between 1 and 100),
  price_piasters integer not null check(price_piasters between 1 and 10000000),
  starts_at timestamptz not null,
  expires_at timestamptz not null check(expires_at>starts_at),
  renewed_from uuid references public.ranna_wash_periods(id)
);
create index ranna_wash_periods_phone on public.ranna_wash_periods(business_id,phone,expires_at desc);

create table public.ranna_wash_uses (
  workspace_id uuid not null references public.ranna_workspaces(id),
  ticket_id uuid not null,
  guest_id uuid not null,
  visit_number bigint not null,
  period_id uuid not null references public.ranna_wash_periods(id),
  covered_piasters integer not null,
  state text not null check(state in ('reserved','redeemed','released')),
  staff_actor uuid not null,
  reserved_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  primary key(workspace_id,ticket_id),
  unique(workspace_id,guest_id)
);
create index ranna_wash_uses_period on public.ranna_wash_uses(period_id);
create table public.ranna_wash_adjustments (
  id uuid primary key,
  period_id uuid not null references public.ranna_wash_periods(id),
  staff_actor uuid not null references auth.users(id),
  workspace_id uuid not null references public.ranna_workspaces(id),
  delta integer not null check(delta between -100 and 100 and delta<>0),
  reason text not null check(length(reason) between 1 and 160),
  created_at timestamptz not null default now()
);
create index ranna_wash_adjustments_period on public.ranna_wash_adjustments(period_id);
alter table public.ranna_wash_periods enable row level security;
alter table public.ranna_wash_uses enable row level security;
alter table public.ranna_wash_adjustments enable row level security;
revoke all on public.ranna_wash_periods,public.ranna_wash_uses,public.ranna_wash_adjustments from public,anon,authenticated;
grant select,insert on public.ranna_wash_periods,public.ranna_wash_adjustments to service_role;
grant update(id) on public.ranna_wash_periods to service_role;
grant select,insert,update on public.ranna_wash_uses to service_role;

create function public.ranna_pass_plate(value text) returns text
language sql immutable set search_path='' as $$
 select regexp_replace(translate(upper(coalesce(value,'')),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'[[:space:]-]+','','g')
$$;

create function public.ranna_pass_balance(pid uuid) returns integer
language sql stable set search_path='' as $$
 select (p.quantity + coalesce((select sum(delta) from public.ranna_wash_adjustments where period_id=p.id),0)
   - (select count(*) from public.ranna_wash_uses where period_id=p.id and state in ('reserved','redeemed')))::integer
 from public.ranna_wash_periods p where p.id=pid
$$;

create function public.ranna_sell_wash_pass(wid uuid, actor uuid, pid uuid, mobile text, vehicle_plate text, service uuid,
  washes integer, paid integer, start_time timestamptz, end_time timestamptz, previous_period uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare bid uuid:=public.ranna_business_workspace(wid); item jsonb; p public.ranna_wash_periods%rowtype;
begin
  if not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,bid)
    and m.user_id=actor and m.role in ('owner','admin','cashier','operator') for share)
    then raise exception 'Membership revoked or insufficient role'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled for share)
    then raise exception 'Business access disabled'; end if;
  perform pg_advisory_xact_lock(hashtextextended(pid::text,27));
  select * into p from public.ranna_wash_periods where id=pid;
  if found then
    if p.business_id<>bid or p.sold_at_branch<>wid or p.sold_by<>actor or
      (p.phone,p.plate,p.service_id,p.quantity,p.price_piasters,p.starts_at,p.expires_at,p.renewed_from)
      is distinct from (mobile,public.ranna_pass_plate(vehicle_plate),service,washes,paid,start_time,end_time,previous_period)
      then raise exception 'Request identifier already used'; end if;
    return p.id;
  end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and selected_plan<>'starter')
    then raise exception 'Choose an available service'; end if;
  select i into item from public.ranna_workspaces w
    cross join lateral jsonb_array_elements(w.data#>'{business,services,items}') i
    where w.id=wid and w.data#>>'{business,type}' in ('car_wash','car_detailing')
    and w.data#>>'{business,servicesEnabled}'='true'
    and i->>'id'=service::text and i->>'active'='true'
    and not coalesce(w.data#>'{business,services,hiddenIds}' ? service::text,false);
  if item is null then raise exception 'Choose an available service'; end if;
  if previous_period is not null and not exists(select 1 from public.ranna_wash_periods p0
    where p0.id=previous_period and p0.business_id=bid and p0.phone=mobile AND p0.plate=public.ranna_pass_plate(vehicle_plate))
    then raise exception 'Pass cannot be renewed'; end if;
  insert into public.ranna_wash_periods(id,business_id,sold_at_branch,sold_by,phone,plate,service_id,service_title,quantity,price_piasters,starts_at,expires_at,renewed_from)
    values(pid,bid,wid,actor,mobile,public.ranna_pass_plate(vehicle_plate),service,item->>'title',washes,paid,start_time,end_time,previous_period);
  return pid;
end $$;

create function public.ranna_adjust_wash_pass(wid uuid, actor uuid, adjustment uuid, pid uuid, amount integer, explanation text)
returns void language plpgsql security invoker set search_path='' as $$
declare bid uuid:=public.ranna_business_workspace(wid); prior public.ranna_wash_adjustments%rowtype;
begin
  if not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,bid)
    and m.user_id=actor and m.role='owner' for share) then raise exception 'Owner access required'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled for share)
    then raise exception 'Business access disabled'; end if;
  perform 1 from public.ranna_wash_periods where id=pid and business_id=bid for update;
  if not found then raise exception 'Pass unavailable'; end if;
  select * into prior from public.ranna_wash_adjustments where id=adjustment;
  if found then
    if (prior.period_id,prior.staff_actor,prior.workspace_id,prior.delta,prior.reason)
      is distinct from (pid,actor,wid,amount,trim(explanation)) then raise exception 'Request identifier already used'; end if;
    return;
  end if;
  if public.ranna_pass_balance(pid)+amount not between 0 and 100 then raise exception 'Invalid wash balance'; end if;
  insert into public.ranna_wash_adjustments(id,period_id,staff_actor,workspace_id,delta,reason)
    values(adjustment,pid,actor,wid,amount,trim(explanation));
end $$;

create function public.ranna_read_wash_passes(wid uuid, actor uuid, mobile text, visit uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare bid uuid:=public.ranna_business_workspace(wid); current_entry jsonb; staff_role text; result jsonb;
begin
  select m.role into staff_role from public.ranna_members m where public.ranna_has_branch(m,wid,bid) and m.user_id=actor;
  if staff_role is null or staff_role='display' then raise exception 'Membership revoked or insufficient role'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled) then raise exception 'Business access disabled'; end if;
  if visit is not null then
    select g into current_entry from public.ranna_workspaces w
      cross join lateral jsonb_array_elements(w.data->'guests') g
      where w.id=wid and g->>'id'=visit::text and g->>'status' in ('waiting','called');
    if current_entry is null then return '[]'::jsonb; end if;
    mobile:=current_entry->>'phone';
  elsif staff_role not in ('owner','admin','cashier','operator') then raise exception 'Membership revoked or insufficient role';
  end if;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.expires_at desc,a.id),'[]') into result from (
    select p.id,p.phone,p.plate,p.service_id,p.service_title,p.quantity,p.price_piasters,p.starts_at,p.expires_at,
      public.ranna_pass_balance(p.id) as remaining,
      case when staff_role='owner' and visit is null then
        (select coalesce(jsonb_agg(to_jsonb(u)||jsonb_build_object('branch',b.data#>>'{business,branch}','staff',m.email,'closed_staff',c.email) order by u.reserved_at desc),'[]') from public.ranna_wash_uses u join public.ranna_workspaces b on b.id=u.workspace_id
         left join public.ranna_members m on m.workspace_id=bid and m.user_id=u.staff_actor
         left join public.ranna_members c on c.workspace_id=bid and c.user_id=u.closed_by where u.period_id=p.id)
        end as uses,
      case when staff_role='owner' and visit is null then
        (select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('staff',m.email) order by a.created_at desc),'[]') from public.ranna_wash_adjustments a left join public.ranna_members m on m.workspace_id=bid and m.user_id=a.staff_actor where a.period_id=p.id)
        end as adjustments
    from public.ranna_wash_periods p where p.business_id=bid and p.phone=mobile and (
      visit is null or (p.plate=public.ranna_pass_plate(current_entry->>'plate')
        and p.starts_at<=now() and p.expires_at>now() and public.ranna_pass_balance(p.id)>0
        and exists(select 1 from public.ranna_workspaces b cross join lateral jsonb_array_elements(b.data#>'{business,services,items}') i
          where b.id=wid and b.data#>>'{business,servicesEnabled}'='true'
          and i->>'id'=p.service_id::text and i->>'active'='true' and not coalesce(b.data#>'{business,services,hiddenIds}' ? p.service_id::text,false))
        and (coalesce(jsonb_array_length(current_entry#>'{services,items}'),0)=0
          or exists(select 1 from jsonb_array_elements(current_entry#>'{services,items}') s where s->>'id'=p.service_id::text))))
    order by p.expires_at desc,p.id limit 20
  ) a;
  return result;
end $$;

create function public.ranna_visit_wash_pass(wid uuid, kind text, visit uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('title',p.service_title,'endsAt',p.expires_at,'state',u.state,'coveredPrice',u.covered_piasters,
    'serviceId',p.service_id,'remaining',public.ranna_pass_balance(p.id))
  from public.ranna_wash_uses u join public.ranna_wash_periods p on p.id=u.period_id
  where u.workspace_id=wid and ((kind='guest' and u.guest_id=visit) or (kind='ticket' and u.ticket_id=visit))
$$;

create function public.ranna_apply_wash_pass(wid uuid, previous jsonb, following jsonb, action_name text, actor_id text)
returns void language plpgsql security invoker set search_path='' as $$
declare ticket jsonb; old_ticket jsonb; guest jsonb; selected_service jsonb; pass public.ranna_wash_periods%rowtype;
        pass_id uuid; bid uuid:=public.ranna_business_workspace(wid);
begin
  for ticket in select value from jsonb_array_elements(following->'tickets') where value ? 'washPassId' loop
    select value into old_ticket from jsonb_array_elements(previous->'tickets') where value->>'id'=ticket->>'id';
    if old_ticket=ticket then continue; end if;
    pass_id:=(ticket->>'washPassId')::uuid;
    if old_ticket is null then
      if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and selected_plan<>'starter')
        then raise exception 'Wash pass unavailable'; end if;
      if action_name<>'guest.start' or ticket->>'guestId' is null or ticket->>'status'<>'preparing' then raise exception 'Invalid wash pass reservation'; end if;
      select value into guest from jsonb_array_elements(previous->'guests') where value->>'id'=ticket->>'guestId' and value->>'status' in ('waiting','called');
      select * into pass from public.ranna_wash_periods where id=pass_id and business_id=bid for update;
      if not found or guest is null or pass.phone is distinct from guest->>'phone' or pass.plate<>public.ranna_pass_plate(guest->>'plate')
        or clock_timestamp()<pass.starts_at or clock_timestamp()>=pass.expires_at or public.ranna_pass_balance(pass_id)<=0
        then raise exception 'Wash pass unavailable'; end if;
      if previous#>>'{business,servicesEnabled}' is distinct from 'true'
        or coalesce(previous#>'{business,services,hiddenIds}' ? pass.service_id::text,false)
        or not exists(select 1 from jsonb_array_elements(previous#>'{business,services,items}') i where i->>'id'=pass.service_id::text and i->>'active'='true')
        then raise exception 'Wash service unavailable at this branch'; end if;
      select i into selected_service from jsonb_array_elements(guest#>'{services,items}') i where i->>'id'=pass.service_id::text;
      if coalesce(jsonb_array_length(guest#>'{services,items}'),0)>0 and selected_service is null then raise exception 'Wash pass does not cover this service'; end if;
      insert into public.ranna_wash_uses(workspace_id,ticket_id,guest_id,visit_number,period_id,covered_piasters,state,staff_actor)
        values(wid,(ticket->>'id')::uuid,(guest->>'id')::uuid,(guest->>'number')::bigint,pass_id,coalesce((selected_service->>'price')::integer,0),'reserved',actor_id::uuid);
    elsif old_ticket->'washPassId' is distinct from ticket->'washPassId' then
      raise exception 'Wash pass reservation cannot change';
    elsif old_ticket->>'status' is distinct from ticket->>'status' and ticket->>'status' in ('collected','cancelled') then
      perform 1 from public.ranna_wash_periods where id=pass_id for update;
      update public.ranna_wash_uses set state=case when ticket->>'status'='collected' then 'redeemed' else 'released' end,
        closed_at=now(),closed_by=actor_id::uuid
        where workspace_id=wid and ticket_id=(ticket->>'id')::uuid and period_id=pass_id and state='reserved';
      if not found then raise exception 'Wash pass reservation unavailable'; end if;
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(previous->'tickets') t
    join jsonb_array_elements(following->'tickets') n on n->>'id'=t->>'id'
    where t ? 'washPassId' and not n ? 'washPassId') then raise exception 'Wash pass reservation cannot be removed'; end if;
end $$;

revoke all on function public.ranna_pass_plate(text),public.ranna_pass_balance(uuid),
  public.ranna_sell_wash_pass(uuid,uuid,uuid,text,text,uuid,integer,integer,timestamptz,timestamptz,uuid),
  public.ranna_adjust_wash_pass(uuid,uuid,uuid,uuid,integer,text),public.ranna_read_wash_passes(uuid,uuid,text,uuid),
  public.ranna_visit_wash_pass(uuid,text,uuid),public.ranna_apply_wash_pass(uuid,jsonb,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.ranna_pass_plate(text),public.ranna_pass_balance(uuid),
  public.ranna_sell_wash_pass(uuid,uuid,uuid,text,text,uuid,integer,integer,timestamptz,timestamptz,uuid),
  public.ranna_adjust_wash_pass(uuid,uuid,uuid,uuid,integer,text),public.ranna_read_wash_passes(uuid,uuid,text,uuid),
  public.ranna_visit_wash_pass(uuid,text,uuid),public.ranna_apply_wash_pass(uuid,jsonb,jsonb,text,text) to service_role;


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
  elsif not exists (
    select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,business_id) and user_id::text=actor_id
      and (role='owner' or (role in ('cashier','counter','operator') and action_name='policy.acknowledge') or (role='admin' and action_name not in ('employee.link','loyalty.void')) or (role in ('cashier','operator') and action_name in ('ticket.create','guest.create','visit.redeem','member.renew','member.link','guest.keysReceived'))
        or (role in ('counter','operator') and action_name in ('ticket.status','guest.status','guest.start','guest.extend','employee.status','guest.keysReceived','visit.redeem'))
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

create or replace function public.ranna_guard_place_access() returns trigger language plpgsql set search_path='' as $$
declare enabled boolean;
begin
 select p.access_enabled into strict enabled from public.ranna_business_plans p where p.workspace_id=public.ranna_business_workspace(new.workspace_id) for share;
 if not enabled then raise exception 'Business access disabled'; end if;
 return new;
end $$;

create or replace function public.ranna_creator_places(search_text text default '',page_number integer default 1,include_demos boolean default false)
returns jsonb language sql set search_path='' as $$
 with places as (
 select w.id,coalesce(nullif(w.data#>>'{business,nameAr}',''),nullif(w.data#>>'{business,name}',''),'نشاط بدون اسم') name,
 (select m.email from public.ranna_members m where m.workspace_id=w.id and m.role='owner' and m.revoked_at is null order by m.id limit 1) owner_email,
 exists(select 1 from public.ranna_internal_workspaces d where d.workspace_id=w.id) demo,
 p.selected_plan,p.billing_cycle,p.access_mode,p.trial_ends_at,p.access_enabled,p.access_version,
 r.id last_payment_id,latest.id recent_receipt_id,r.paid_on last_paid_on,r.selected_plan last_paid_plan,r.billing_cycle last_paid_cycle,r.recorded_at last_recorded_at,
 r.note last_payment_note, pending.plan_request
 from public.ranna_workspaces w left join public.ranna_business_plans p on p.workspace_id=w.id
 left join lateral (select * from public.ranna_manual_payments x where x.workspace_id=w.id order by x.paid_on desc,x.recorded_at desc,x.id desc limit 1) r on true
 left join lateral (select x.id from public.ranna_manual_payments x where x.workspace_id=w.id order by x.recorded_at desc,x.id desc limit 1) latest on true
 left join lateral (select jsonb_build_object('id',q.id,'selected_plan',q.selected_plan,'billing_cycle',q.billing_cycle,'requested_at',q.requested_at) plan_request
 from public.ranna_plan_requests q where q.workspace_id=w.id and q.status='pending' limit 1) pending on true
 where w.business_workspace_id is null
 ), visible as (
 select * from places where (include_demos or not demo) and position(lower(left(search_text,80)) in lower(name||' '||coalesce(owner_email,'')))>0
 ), counts as (select count(*) total,greatest(1,ceil(count(*)/12.0)::int) pages from visible), paging as (
 select *,least(greatest(page_number,1),pages) page from counts
 )
 select jsonb_build_object('total',total,'pages',pages,'page',page,'places',coalesce((select jsonb_agg(to_jsonb(v) order by v.name,v.id) from (select * from visible order by name,id limit 12 offset ((select page from paging)-1)*12) v),'[]'::jsonb)) from paging;
$$;

create or replace function public.ranna_claim_jobs(only_workspace uuid default null)
returns setof public.ranna_push_jobs language sql set search_path = '' as $$
  update public.ranna_push_jobs set attempts=attempts+1,next_attempt_at=now()+interval '60 seconds'
  where id in (select id from public.ranna_push_jobs where completed_at is null and next_attempt_at<=now()
    and exists(select 1 from public.ranna_business_plans p where p.workspace_id=public.ranna_business_workspace(ranna_push_jobs.workspace_id) and p.access_enabled)
    and (only_workspace is null or workspace_id=only_workspace) order by next_attempt_at for update skip locked limit 20)
  returning *;
$$;

create or replace function public.ranna_due_queues() returns table(id uuid) language sql set search_path = '' as $$
  select w.id from public.ranna_workspaces w
  where exists(select 1 from public.ranna_business_plans p where p.workspace_id=coalesce(w.business_workspace_id,w.id) and p.access_enabled)
  and exists (select 1 from jsonb_array_elements(w.data->'guests') g
    where g->>'status'='called' and g->>'skipMode'='auto'
    and (g->>'deadlineAt')::bigint <= (extract(epoch from now())*1000)::bigint)
  order by w.id limit 50;
$$;

create or replace function public.ranna_due_reports(period text,mail_ready boolean default false) returns table(workspace_id uuid) language sql stable set search_path='' as $$
 select s.workspace_id from public.ranna_report_settings s join public.ranna_business_plans p on p.workspace_id=public.ranna_business_workspace(s.workspace_id)
 left join public.ranna_monthly_reports r on r.workspace_id=s.workspace_id and r.month=period
 left join public.ranna_report_mail m on m.workspace_id=s.workspace_id and m.month=period
 where p.access_enabled and p.selected_plan='business' and (r.workspace_id is null or (mail_ready and s.email_enabled and
 (m.workspace_id is null or (m.status in ('pending','failed','sending') and m.attempts<5 and m.next_attempt_at<=now() and coalesce(m.lease_until,now())<=now()))))
 order by r.generated_at nulls first,s.workspace_id limit 2;
$$;

create or replace function public.ranna_discover_centers(search_text text default '',page_number integer default 1,center_id uuid default null)
returns jsonb language sql stable set search_path='' as $$
 with centers as (
 select w.id,w.data,p.selected_plan,p.access_mode,p.trial_ends_at,
 (select round(avg(r.rating),1) from public.ranna_center_reviews r where r.workspace_id=w.id) rating,
 (select count(*) from public.ranna_center_reviews r where r.workspace_id=w.id) review_count
 from public.ranna_workspaces w join public.ranna_business_plans p on p.workspace_id=coalesce(w.business_workspace_id,w.id)
 where p.access_enabled and w.data#>>'{business,configured}'='true'
 and w.data#>>'{business,type}' in ('car_wash','car_detailing')
 and not exists(select 1 from public.ranna_internal_workspaces i where i.workspace_id=coalesce(w.business_workspace_id,w.id))
 and (center_id is null or w.id=center_id)
 and position(lower(left(search_text,80)) in lower(coalesce(w.data#>>'{business,name}','')||' '||coalesce(w.data#>>'{business,nameAr}','')||' '||coalesce(w.data#>>'{business,branch}','')))>0
 ), page as (select * from centers order by lower(data#>>'{business,name}'),id limit 12 offset (greatest(1,least(page_number,100000))-1)*12)
 select jsonb_build_object('total',(select count(*) from centers),'items',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('reviews',case when center_id is null then '[]'::jsonb else
 (select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) from (select rating,comment,created_at as "createdAt" from public.ranna_center_reviews where workspace_id=p.id order by created_at desc,customer_id limit 10) r) end)) from page p),'[]'::jsonb));
$$;

create or replace function public.ranna_save_center_review(wid uuid,reviewer uuid,visit_kind text,visit uuid,score integer,review_text text)
returns void language plpgsql set search_path='' as $$
declare entry jsonb;w jsonb;
begin
 if not ranna_private.trial_identity_matches(reviewer,null,true) then raise exception 'Verified customer required'; end if;
 select data into strict w from public.ranna_workspaces where id=wid for share;
 if not exists(select 1 from public.ranna_business_plans where workspace_id=public.ranna_business_workspace(wid) and access_enabled) or exists(select 1 from public.ranna_internal_workspaces where workspace_id=public.ranna_business_workspace(wid))
 or w#>>'{business,configured}'<>'true' or w#>>'{business,type}' not in ('car_wash','car_detailing') then raise exception 'Center unavailable'; end if;
 if visit_kind not in ('guest','ticket') then raise exception 'Invalid visit'; end if;
 select value into entry from jsonb_array_elements(w->case when visit_kind='guest' then 'guests' else 'tickets' end) where value->>'id'=visit::text;
 if entry is null then select data into entry from public.ranna_ticket_archive where workspace_id=wid and kind=visit_kind and id=visit; end if;
 if entry is null or entry->>'status' not in ('completed','collected','seated') then raise exception 'Completed visit required'; end if;
 -- A service ticket and its queue guest represent the same physical visit.
 if visit_kind='ticket' and entry->>'guestId' is not null then visit_kind:='guest';visit:=(entry->>'guestId')::uuid;end if;
 if exists(select 1 from public.ranna_queue_bookings where workspace_id=wid and guest_id=visit and customer_id<>reviewer) then raise exception 'Visit belongs to another account'; end if;
 if exists(select 1 from public.ranna_members m where m.workspace_id=public.ranna_business_workspace(wid) and m.revoked_at is null and ranna_private.trial_identity_matches(reviewer,m.email,true)) then raise exception 'Team cannot review own center'; end if;
 insert into public.ranna_center_reviews(workspace_id,customer_id,kind,visit_id,rating,comment) values(wid,reviewer,visit_kind,visit,score,trim(review_text))
 on conflict(workspace_id,customer_id) do update set rating=excluded.rating,comment=excluded.comment,updated_at=now();
end $$;

create or replace function public.ranna_book_queue(wid uuid,expected_version bigint,next_data jsonb,rid uuid,actor_id text,action_name text,event jsonb,booking_customer uuid)
returns jsonb language plpgsql set search_path='' as $$
declare current_data jsonb;existing uuid;saved boolean;entry jsonb;
begin
 if not ranna_private.trial_identity_matches(booking_customer,null,true) then raise exception 'Verified customer required'; end if;
 select data into strict current_data from public.ranna_workspaces where id=wid for update;
 if exists(select 1 from public.ranna_internal_workspaces where workspace_id=public.ranna_business_workspace(wid)) then raise exception 'Center unavailable'; end if;
 if current_data#>>'{business,type}' not in ('car_wash','car_detailing') or current_data#>>'{business,returnEnabled}'='false' then raise exception 'Online booking unavailable'; end if;
 select b.guest_id into existing from public.ranna_queue_bookings b where b.workspace_id=wid and b.customer_id=booking_customer and
 (b.guest_id=rid or exists(select 1 from jsonb_array_elements(current_data->'guests') g where g->>'id'=b.guest_id::text and g->>'status' in ('waiting','called','in_service','ready'))) order by b.created_at desc limit 1;
 if existing is not null then return jsonb_build_object('saved',true,'existing',true,'guestId',existing); end if;
 if exists(select 1 from public.ranna_commands where workspace_id=wid and request_id=rid) then raise exception 'Booking request already used'; end if;
 select value into entry from jsonb_array_elements(next_data->'guests') where value->>'id'=rid::text;
 if action_name<>'guest.join' or entry is null or entry->>'keysHandedOver'<>'false' then raise exception 'Invalid booking'; end if;
 saved:=public.ranna_commit(wid,expected_version,next_data,rid,actor_id,action_name,event);
 if not saved then return jsonb_build_object('saved',false); end if;
 insert into public.ranna_queue_bookings(workspace_id,guest_id,customer_id) values(wid,rid,booking_customer);
 return jsonb_build_object('saved',true,'guestId',rid,'existing',false);
end $$;

-- A shared menu update invalidates in-flight service selections in every branch
-- while retaining each branch's unavailable items.
create function public.ranna_sync_branch_menu() returns trigger
language plpgsql security invoker set search_path='' as $$
declare menu jsonb:=new.data#>'{business,services}';
begin
  if new.business_workspace_id is not null then return null; end if;
  if new.data#>'{business,servicesEnabled}' is distinct from old.data#>'{business,servicesEnabled}' then
    update public.ranna_workspaces w set data=jsonb_set(w.data,'{business,servicesEnabled}',
      coalesce(new.data#>'{business,servicesEnabled}','false'::jsonb)),version=w.version+1
      where w.business_workspace_id=new.id and w.data#>'{business,servicesEnabled}' is distinct from new.data#>'{business,servicesEnabled}';
  end if;
  if menu is null or menu is not distinct from old.data#>'{business,services}' then return null; end if;
  update public.ranna_workspaces w set data=jsonb_set(w.data,'{business,services}',
    menu||jsonb_build_object('revision',coalesce((w.data#>>'{business,services,revision}')::bigint,0)+1,
      'hiddenIds',coalesce((select jsonb_agg(h.value) from jsonb_array_elements(coalesce(w.data#>'{business,services,hiddenIds}','[]')) h
        where exists(select 1 from jsonb_array_elements(menu->'items') i where i->'id'=h.value)),'[]'))),
    version=w.version+1 where w.business_workspace_id=new.id;
  return null;
end $$;
revoke all on function public.ranna_sync_branch_menu() from public,anon,authenticated;
grant execute on function public.ranna_sync_branch_menu() to service_role;
create trigger ranna_sync_branch_menu after update of data on public.ranna_workspaces
  for each row execute function public.ranna_sync_branch_menu();

create or replace function public.ranna_creator_overview(include_demos boolean default false,place_page integer default 1,issue_page integer default 1,search text default '',state_filter text default 'all') returns jsonb language sql set search_path='' as $$
 with scope as (
 select w.*,coalesce(w.business_workspace_id,w.id) business_id,exists(select 1 from public.ranna_internal_workspaces d where d.workspace_id=coalesce(w.business_workspace_id,w.id)) demo,
 (select max(c.created_at) from public.ranna_commands c where c.workspace_id=w.id and c.action in ('ticket.create','ticket.details','ticket.status','guest.join','guest.create','guest.status','guest.start','member.enroll','member.redeem')) last_activity,
 (select email from public.ranna_members m where m.workspace_id=w.id and m.role='owner' and m.revoked_at is null limit 1) owner_email
 from public.ranna_workspaces w where include_demos or not exists(select 1 from public.ranna_internal_workspaces d where d.workspace_id=coalesce(w.business_workspace_id,w.id))
 ), places as (
 select s.id,s.demo,s.owner_email,s.created_at,(select max(b.last_activity) from scope b where b.business_id=s.id) last_activity,coalesce(s.data#>>'{business,nameAr}',s.data#>>'{business,name}','') name,
 case when not coalesce((s.data#>>'{business,configured}')::boolean,false) then 'setup' when (select max(b.last_activity) from scope b where b.business_id=s.id)>now()-interval '24 hours' then 'active' else 'inactive' end status,
 (select count(*) from public.ranna_members m where m.workspace_id=s.id and m.role<>'owner' and m.revoked_at is null) staff,
 (select count(*) from public.ranna_guest_profiles g join scope b on b.id=g.workspace_id where b.business_id=s.id) visitors,
 (select count(*) from scope b cross join lateral jsonb_array_elements(b.data->'guests') g where b.business_id=s.id and g->>'status' in ('waiting','called')) waiting,
 (select count(*) from scope b cross join lateral jsonb_array_elements(b.data->'tickets') t where b.business_id=s.id and t->>'status'='preparing' and t->>'phone' is not null and (t->>'createdAt')::bigint < extract(epoch from now())*1000-coalesce((b.data#>>'{business,operations,stalledMinutes}')::integer,45)*60000) stalled,
 (select count(*) from scope b cross join lateral jsonb_array_elements(b.data->'tickets') t where b.business_id=s.id and t->>'status'='ready' and (t->>'readyAt')::bigint < extract(epoch from now())*1000-coalesce((b.data#>>'{business,operations,pickupMinutes}')::integer,15)*60000) uncollected,
 (select coalesce(sum(i.occurrences),0) from public.ranna_incidents i join scope b on b.id=i.workspace_id where b.business_id=s.id and i.last_seen>now()-interval '24 hours') errors,
 (select count(*) from public.ranna_push_jobs j join scope b on b.id=j.workspace_id where b.business_id=s.id and j.completed_at is null and j.attempts>=5 and j.ready_at>extract(epoch from now()-interval '24 hours')*1000) failed_push
 from scope s where s.business_workspace_id is null
 ), visible as (select * from places where (state_filter='all' or status=state_filter) and position(lower(left(search,80)) in lower(name||' '||coalesce(owner_email,'')))>0),
 issues as (select i.id,i.workspace_id,p.name business,i.code,i.route,i.occurrences,i.first_seen,i.last_seen from public.ranna_incidents i left join scope b on b.id=i.workspace_id left join places p on p.id=b.business_id where i.last_seen>now()-interval '24 hours' and (i.workspace_id is null or exists(select 1 from scope s where s.id=i.workspace_id))),
 customer_ids as (
 select (m->>'customerId')::uuid id from scope s cross join lateral jsonb_array_elements(s.data->'members') m where m->>'customerId' is not null
 union select g.customer_id from public.ranna_guest_profiles g join scope s on s.id=g.workspace_id where g.customer_id is not null
 union select r.customer_id from public.ranna_loyalty_link_requests r join scope s on s.id=r.workspace_id
 )
 select jsonb_build_object('generatedAt',now(),'summary',jsonb_build_object(
 'places',(select count(*) from places),'active',(select count(*) from places where status='active'),'setup',(select count(*) from places where status='setup'),
 'registeredGuests',(select count(*) from public.ranna_customer_accounts a where a.id in(select id from customer_ids)),
 'uniqueVisitors',(select count(distinct g.phone) from public.ranna_guest_profiles g join scope s on s.id=g.workspace_id),
 'checkIns',(select coalesce(sum(g.visits),0) from public.ranna_guest_profiles g join scope s on s.id=g.workspace_id),
 'errors',(select coalesce(sum(occurrences),0) from issues),
 'failedPush',(select coalesce(sum(failed_push),0) from places),'followUps',(select coalesce(sum(stalled+uncollected),0) from places)),
 'businesses',coalesce((select jsonb_agg(to_jsonb(p)) from(select * from visible order by last_activity desc nulls last,id limit 12 offset (greatest(1,least(place_page,100000))-1)*12)p),'[]'::jsonb),
 'businessPages',greatest(1,ceil((select count(*) from visible)/12.0)),
 'incidents',coalesce((select jsonb_agg(to_jsonb(i)) from(select * from issues order by last_seen desc,id limit 12 offset (greatest(1,least(issue_page,100000))-1)*12)i),'[]'::jsonb),
 'incidentPages',greatest(1,ceil((select count(*) from issues)/12.0)));
$$;
