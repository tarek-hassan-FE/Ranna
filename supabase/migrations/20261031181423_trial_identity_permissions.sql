-- Keep Auth tables private. Application RPCs get only a boolean identity check.
create schema if not exists ranna_private;
revoke all on schema ranna_private from public,anon,authenticated;
grant usage on schema ranna_private to service_role;
create function ranna_private.trial_identity_matches(actor uuid, actor_email text, confirmed boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from auth.users u where u.id=actor
      and (actor_email is null or lower(to_jsonb(u)->>'email')=actor_email)
      and (not confirmed or to_jsonb(u)->>'email_confirmed_at' is not null)
  );
$$;
revoke all on function ranna_private.trial_identity_matches(uuid,text,boolean) from public,anon,authenticated;
grant execute on function ranna_private.trial_identity_matches(uuid,text,boolean) to service_role;

-- The public application functions remain SECURITY INVOKER and service-only.
create or replace function public.ranna_request_trial(actor uuid, actor_email text, business_type text, selected_plan text, billing_cycle text)
returns boolean language plpgsql set search_path='' as $$
begin
  if not ranna_private.trial_identity_matches(actor,lower(actor_email),false) then return false; end if;
  if exists(select 1 from public.ranna_members m where m.email=lower(actor_email)) then return false; end if;
  insert into public.ranna_trial_requests(user_id,email,business_type,selected_plan,billing_cycle)
    values(actor,lower(actor_email),business_type,selected_plan,billing_cycle) on conflict do nothing;
  return true;
end $$;

create or replace function public.ranna_review_trial(request_id uuid, reviewer uuid, decision text)
returns boolean language plpgsql set search_path='' as $$
declare r public.ranna_trial_requests%rowtype;
begin
  if decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
  select * into r from public.ranna_trial_requests where id=request_id for update;
  if not found or r.status<>'pending' then return false; end if;
  if not ranna_private.trial_identity_matches(reviewer,null,false) then raise exception 'Invalid reviewer'; end if;
  if decision='approved' then
    if not ranna_private.trial_identity_matches(r.user_id,r.email,true) then raise exception 'Confirm email before approval'; end if;
    if exists(select 1 from public.ranna_members where email=r.email) then raise exception 'Account already has membership'; end if;
  end if;
  update public.ranna_trial_requests set status=decision,decided_by=reviewer,decided_at=clock_timestamp() where id=request_id;
  return true;
end $$;

-- Approval is bound to verified user AND email, not editable user metadata.
create or replace function public.ranna_provision_trial_owner(actor uuid, actor_email text, initial_data jsonb)
returns boolean language plpgsql set search_path='' as $$
declare r public.ranna_trial_requests%rowtype;
begin
  select * into r from public.ranna_trial_requests where user_id=actor and email=lower(actor_email) for update;
  if not found or r.status<>'approved' then return false; end if;
  if not ranna_private.trial_identity_matches(actor,r.email,true) then return false; end if;
  if exists(select 1 from public.ranna_members where email=r.email) then return false; end if;
  perform public.ranna_provision_owner(actor,r.email,initial_data || jsonb_build_object('registrationPlan',r.selected_plan,'registrationCycle',r.billing_cycle));
  if not exists(select 1 from public.ranna_members where email=r.email and user_id=actor and workspace_id=actor and role='owner' and revoked_at is null) then
    raise exception 'Account already has membership';
  end if;
  return true;
end $$;
revoke all on function public.ranna_request_trial(uuid,text,text,text,text),public.ranna_review_trial(uuid,uuid,text),public.ranna_provision_trial_owner(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ranna_request_trial(uuid,text,text,text,text),public.ranna_review_trial(uuid,uuid,text),public.ranna_provision_trial_owner(uuid,text,jsonb) to service_role;

create or replace function public.ranna_list_trial_requests(state_filter text default 'pending', page_number integer default 1, search_text text default '')
returns jsonb language plpgsql set search_path='' as $$
declare total integer; items jsonb;
begin
  if state_filter not in ('all','pending','approved','rejected') or page_number<1 or page_number>100000 or length(search_text)>80 then raise exception 'Invalid filter'; end if;
  select count(*) into total from public.ranna_trial_requests r where (state_filter='all' or r.status=state_filter) and position(lower(search_text) in r.email)>0;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.requested_at,x.id),'[]'::jsonb) into items from (
    select r.*, ranna_private.trial_identity_matches(r.user_id,r.email,true) as email_verified
    from public.ranna_trial_requests r
    where (state_filter='all' or r.status=state_filter) and position(lower(search_text) in r.email)>0
    order by r.requested_at,r.id limit 12 offset (page_number-1)*12
  ) x;
  return jsonb_build_object('requests',items,'total',total,'pages',greatest(1,ceil(total/12.0)),'page',page_number);
end $$;
revoke all on function public.ranna_list_trial_requests(text,integer,text) from public,anon,authenticated;
grant execute on function public.ranna_list_trial_requests(text,integer,text) to service_role;
