-- Package selection is a preference, not proof of payment. Existing pilots retain access.
create table public.ranna_business_plans (
  workspace_id uuid primary key references public.ranna_workspaces(id) on delete cascade,
  selected_plan text not null default 'growth' check (selected_plan in ('starter','growth','business')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly','annual')),
  access_mode text not null check (access_mode in ('trial','pilot')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  check ((access_mode='pilot' and trial_started_at is null and trial_ends_at is null)
    or (access_mode='trial' and trial_started_at is not null and trial_ends_at=trial_started_at+interval '168 hours'))
);
alter table public.ranna_business_plans enable row level security;
revoke all on public.ranna_business_plans from public,anon,authenticated;
grant all on public.ranna_business_plans to service_role;
insert into public.ranna_business_plans(workspace_id,access_mode)
  select id,'pilot' from public.ranna_workspaces;

create function public.ranna_start_business_trial() returns trigger
language plpgsql set search_path='' as $$
declare started timestamptz := clock_timestamp();
begin
  insert into public.ranna_business_plans(workspace_id,access_mode,trial_started_at,trial_ends_at)
    values(new.id,'trial',started,started+interval '168 hours');
  return new;
end $$;
create trigger ranna_start_business_trial after insert on public.ranna_workspaces
  for each row execute function public.ranna_start_business_trial();

-- Called only after verified identity + owner allowlist, never grants ownership from metadata.
create or replace function public.ranna_provision_owner(actor uuid, actor_email text, initial_data jsonb)
returns void language plpgsql set search_path='' as $$
declare inserted uuid; preferred text; cycle text;
begin
  preferred := coalesce(initial_data->>'registrationPlan','growth');
  cycle := coalesce(initial_data->>'registrationCycle','monthly');
  if preferred not in ('starter','growth','business') or cycle not in ('monthly','annual') then
    raise exception 'Invalid plan preference';
  end if;
  insert into public.ranna_workspaces(id,data)
    values(actor,initial_data-'registrationPlan'-'registrationCycle') on conflict do nothing returning id into inserted;
  if inserted is not null then
    update public.ranna_business_plans set selected_plan=preferred,billing_cycle=cycle where workspace_id=inserted;
  end if;
  insert into public.ranna_members(workspace_id,email,user_id,role)
    values(actor,lower(actor_email),actor,'owner') on conflict(email) do nothing;
end $$;

-- The durable command insert shares the CAS transaction: rejection rolls back state and outbox.
-- Completing existing tickets, notifications, loyalty and reading records remain available.
create function public.ranna_guard_trial_intake() returns trigger
language plpgsql set search_path='' as $$
declare plan public.ranna_business_plans%rowtype;
begin
  if new.action in ('ticket.create','guest.create','guest.join') then
    select * into plan from public.ranna_business_plans where workspace_id=new.workspace_id for share;
    if plan.workspace_id is null then raise exception 'Business plan unavailable'; end if;
    if plan.access_mode='trial' and clock_timestamp()>=plan.trial_ends_at then
      raise exception 'Business trial expired';
    end if;
  end if;
  return new;
end $$;
create trigger ranna_guard_trial_intake before insert on public.ranna_commands
  for each row execute function public.ranna_guard_trial_intake();
revoke all on function public.ranna_start_business_trial(), public.ranna_guard_trial_intake() from public,anon,authenticated;
grant execute on function public.ranna_start_business_trial(), public.ranna_guard_trial_intake() to service_role;
