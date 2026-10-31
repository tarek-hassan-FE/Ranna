-- Private approval records; only the verified creator's server routes review them.
create table public.ranna_trial_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null unique check(email=lower(email) and length(email)<=254),
  business_type text not null check(business_type in ('car_wash','car_detailing')),
  selected_plan text not null check(selected_plan in ('starter','growth','business')),
  billing_cycle text not null check(billing_cycle in ('monthly','annual')),
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  check((status='pending' and decided_at is null) or (status<>'pending' and decided_at is not null))
);
create index ranna_trial_requests_status_created on public.ranna_trial_requests(status,requested_at,id);
alter table public.ranna_trial_requests enable row level security;
revoke all on public.ranna_trial_requests from public,anon,authenticated;
grant all on public.ranna_trial_requests to service_role;

-- Fake/obfuscated signUp users cannot create requests. Retrying never resets a decision.
create function public.ranna_request_trial(actor uuid, actor_email text, business_type text, selected_plan text, billing_cycle text)
returns boolean language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from auth.users u where u.id=actor and lower(to_jsonb(u)->>'email')=lower(actor_email)) then return false; end if;
  if exists(select 1 from public.ranna_members m where m.email=lower(actor_email)) then return false; end if;
  insert into public.ranna_trial_requests(user_id,email,business_type,selected_plan,billing_cycle)
    values(actor,lower(actor_email),business_type,selected_plan,billing_cycle) on conflict do nothing;
  return true;
end $$;

create function public.ranna_review_trial(request_id uuid, reviewer uuid, decision text)
returns boolean language plpgsql set search_path='' as $$
declare r public.ranna_trial_requests%rowtype;
begin
  if decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
  select * into r from public.ranna_trial_requests where id=request_id for update;
  if not found or r.status<>'pending' then return false; end if;
  if not exists(select 1 from auth.users where id=reviewer) then raise exception 'Invalid reviewer'; end if;
  if decision='approved' then
    if not exists(select 1 from auth.users u where u.id=r.user_id and lower(to_jsonb(u)->>'email')=r.email and to_jsonb(u)->>'email_confirmed_at' is not null) then raise exception 'Confirm email before approval'; end if;
    if exists(select 1 from public.ranna_members where email=r.email) then raise exception 'Account already has membership'; end if;
  end if;
  update public.ranna_trial_requests set status=decision,decided_by=reviewer,decided_at=clock_timestamp() where id=request_id;
  return true;
end $$;

-- Approval is bound to verified user AND email, not editable user metadata.
create function public.ranna_provision_trial_owner(actor uuid, actor_email text, initial_data jsonb)
returns boolean language plpgsql set search_path='' as $$
declare r public.ranna_trial_requests%rowtype;
begin
  select * into r from public.ranna_trial_requests where user_id=actor and email=lower(actor_email) for update;
  if not found or r.status<>'approved' then return false; end if;
  if not exists(select 1 from auth.users u where u.id=actor and lower(to_jsonb(u)->>'email')=r.email and to_jsonb(u)->>'email_confirmed_at' is not null) then return false; end if;
  if exists(select 1 from public.ranna_members where email=r.email) then return false; end if;
  perform public.ranna_provision_owner(actor,r.email,initial_data || jsonb_build_object('registrationPlan',r.selected_plan,'registrationCycle',r.billing_cycle));
  if not exists(select 1 from public.ranna_members where email=r.email and user_id=actor and workspace_id=actor and role='owner' and revoked_at is null) then
    raise exception 'Account already has membership';
  end if;
  return true;
end $$;
revoke all on function public.ranna_request_trial(uuid,text,text,text,text),public.ranna_review_trial(uuid,uuid,text),public.ranna_provision_trial_owner(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ranna_request_trial(uuid,text,text,text,text),public.ranna_review_trial(uuid,uuid,text),public.ranna_provision_trial_owner(uuid,text,jsonb) to service_role;

create function public.ranna_list_trial_requests(state_filter text default 'pending', page_number integer default 1, search_text text default '')
returns jsonb language plpgsql set search_path='' as $$
declare total integer; items jsonb;
begin
  if state_filter not in ('all','pending','approved','rejected') or page_number<1 or page_number>100000 or length(search_text)>80 then raise exception 'Invalid filter'; end if;
  select count(*) into total from public.ranna_trial_requests r where (state_filter='all' or r.status=state_filter) and position(lower(search_text) in r.email)>0;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.requested_at,x.id),'[]'::jsonb) into items from (
    select r.*, (to_jsonb(u)->>'email_confirmed_at' is not null and lower(to_jsonb(u)->>'email')=r.email) as email_verified
    from public.ranna_trial_requests r join auth.users u on u.id=r.user_id
    where (state_filter='all' or r.status=state_filter) and position(lower(search_text) in r.email)>0
    order by r.requested_at,r.id limit 12 offset (page_number-1)*12
  ) x;
  return jsonb_build_object('requests',items,'total',total,'pages',greatest(1,ceil(total/12.0)),'page',page_number);
end $$;
revoke all on function public.ranna_list_trial_requests(text,integer,text) from public,anon,authenticated;
grant execute on function public.ranna_list_trial_requests(text,integer,text) to service_role;
