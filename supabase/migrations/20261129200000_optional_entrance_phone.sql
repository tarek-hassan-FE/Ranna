-- Entrance visits may reach handover with vehicle details and no phone.
create or replace function public.ranna_is_vehicle_handover(previous jsonb, following jsonb)
returns boolean language sql immutable set search_path='' as $$
  with before_tickets as (
    select value as item from jsonb_array_elements(previous->'tickets')
  ), after_tickets as (
    select value as item from jsonb_array_elements(following->'tickets')
  ), changes as (
    select b.item as prior, a.item as current from after_tickets a
      left join before_tickets b on b.item->>'id'=a.item->>'id'
      where a.item is distinct from b.item
  )
  select (select count(*) from changes)=1
    and exists(select 1 from changes
      where prior->>'status'='ready' and current->>'status'='collected'
        and (nullif(prior->>'phone','') is not null or (
          nullif(prior->>'guestId','') is not null and
          coalesce(nullif(prior->>'carModel',''), nullif(prior->>'plate','')) is not null))
        and jsonb_typeof(current->'collectedAt')='number'
        and prior-array['status','collectedAt','loyaltyAward'] = current-array['status','collectedAt','loyaltyAward'])
    and not exists(select 1 from before_tickets b where b.item->>'status' in ('ready','preparing')
      and not exists(select 1 from after_tickets a where a.item->>'id'=b.item->>'id'))
$$;

-- Phone-free visits count toward check-ins and service follow-ups without creating a guest profile.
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
 (select count(*) from scope b cross join lateral jsonb_array_elements(b.data->'tickets') t where b.business_id=s.id and t->>'status'='preparing' and (nullif(t->>'phone','') is not null or (nullif(t->>'guestId','') is not null and coalesce(nullif(t->>'carModel',''),nullif(t->>'plate','')) is not null)) and (t->>'createdAt')::bigint < extract(epoch from now())*1000-coalesce((b.data#>>'{business,operations,stalledMinutes}')::integer,45)*60000) stalled,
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
 'checkIns',(select coalesce(sum(g.visits),0) from public.ranna_guest_profiles g join scope s on s.id=g.workspace_id)
   + (select count(*) from public.ranna_report_sources r join scope s on s.id=r.workspace_id
      where r.kind='guest' and r.phone is null and s.data#>>'{business,type}' in ('car_wash','car_detailing')
        and coalesce(nullif(r.data->>'carModel',''),nullif(r.data->>'plate','')) is not null),
 'errors',(select coalesce(sum(occurrences),0) from issues),
 'failedPush',(select coalesce(sum(failed_push),0) from places),'followUps',(select coalesce(sum(stalled+uncollected),0) from places)),
 'businesses',coalesce((select jsonb_agg(to_jsonb(p)) from(select * from visible order by last_activity desc nulls last,id limit 12 offset (greatest(1,least(place_page,100000))-1)*12)p),'[]'::jsonb),
 'businessPages',greatest(1,ceil((select count(*) from visible)/12.0)),
 'incidents',coalesce((select jsonb_agg(to_jsonb(i)) from(select * from issues order by last_seen desc,id limit 12 offset (greatest(1,least(issue_page,100000))-1)*12)i),'[]'::jsonb),
 'incidentPages',greatest(1,ceil((select count(*) from issues)/12.0)));
$$;
