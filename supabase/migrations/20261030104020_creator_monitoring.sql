create table public.ranna_internal_workspaces(workspace_id uuid primary key references public.ranna_workspaces(id) on delete cascade,kind text not null check(kind='demo'));
create table public.ranna_incidents(
 id uuid primary key default gen_random_uuid(),workspace_id uuid references public.ranna_workspaces(id) on delete set null,
 code text not null check(code in ('api_unavailable','queue_settlement_failed','push_delivery_failed')),
 route text not null, fingerprint text not null unique,occurrences integer not null default 1,
 first_seen timestamptz not null default now(),last_seen timestamptz not null default now()
);
create index ranna_incidents_recent on public.ranna_incidents(last_seen desc);
alter table public.ranna_incidents enable row level security;
alter table public.ranna_internal_workspaces enable row level security;
revoke all on public.ranna_incidents,public.ranna_internal_workspaces from public,anon,authenticated;
grant all on public.ranna_incidents,public.ranna_internal_workspaces to service_role;
create function public.ranna_record_incident(wid uuid,issue_code text,source text) returns void language sql set search_path='' as $$
 insert into public.ranna_incidents(workspace_id,code,route,fingerprint)
 values(wid,issue_code,left(source,80),coalesce(wid::text,'global')||':'||issue_code||':'||left(source,80)||':'||floor(extract(epoch from now())/300)::text)
 on conflict(fingerprint) do update set occurrences=ranna_incidents.occurrences+1,last_seen=now();
$$;
create function public.ranna_creator_overview(include_demos boolean default false,place_page integer default 1,issue_page integer default 1,search text default '',state_filter text default 'all') returns jsonb language sql set search_path='' as $$
 with scope as (
 select w.*,exists(select 1 from public.ranna_internal_workspaces d where d.workspace_id=w.id) demo,
 (select max(c.created_at) from public.ranna_commands c where c.workspace_id=w.id and c.action in ('ticket.create','ticket.details','ticket.status','guest.join','guest.create','guest.status','guest.start','member.enroll','member.redeem')) last_activity,
 (select email from public.ranna_members m where m.workspace_id=w.id and m.role='owner' and m.revoked_at is null limit 1) owner_email
 from public.ranna_workspaces w where include_demos or not exists(select 1 from public.ranna_internal_workspaces d where d.workspace_id=w.id)
 ), places as (
 select s.id,s.demo,s.owner_email,s.created_at,s.last_activity,coalesce(s.data#>>'{business,nameAr}',s.data#>>'{business,name}','') name,
 case when not coalesce((s.data#>>'{business,configured}')::boolean,false) then 'setup' when s.last_activity>now()-interval '24 hours' then 'active' else 'inactive' end status,
 (select count(*) from public.ranna_members m where m.workspace_id=s.id and m.role<>'owner' and m.revoked_at is null) staff,
 (select count(*) from public.ranna_guest_profiles g where g.workspace_id=s.id) visitors,
 (select count(*) from jsonb_array_elements(s.data->'guests') g where g->>'status' in ('waiting','called')) waiting,
 (select count(*) from jsonb_array_elements(s.data->'tickets') t where t->>'status'='preparing' and t->>'phone' is not null and (t->>'createdAt')::bigint < extract(epoch from now())*1000-coalesce((s.data#>>'{business,operations,stalledMinutes}')::integer,45)*60000) stalled,
 (select count(*) from jsonb_array_elements(s.data->'tickets') t where t->>'status'='ready' and (t->>'readyAt')::bigint < extract(epoch from now())*1000-coalesce((s.data#>>'{business,operations,pickupMinutes}')::integer,15)*60000) uncollected,
 (select coalesce(sum(i.occurrences),0) from public.ranna_incidents i where i.workspace_id=s.id and i.last_seen>now()-interval '24 hours') errors,
 (select count(*) from public.ranna_push_jobs j where j.workspace_id=s.id and j.completed_at is null and j.attempts>=5 and j.ready_at>extract(epoch from now()-interval '24 hours')*1000) failed_push
 from scope s
 ), visible as (select * from places where (state_filter='all' or status=state_filter) and position(lower(left(search,80)) in lower(name||' '||coalesce(owner_email,'')))>0),
 issues as (select i.id,i.workspace_id,p.name business,i.code,i.route,i.occurrences,i.first_seen,i.last_seen from public.ranna_incidents i left join places p on p.id=i.workspace_id where i.last_seen>now()-interval '24 hours' and (i.workspace_id is null or exists(select 1 from scope s where s.id=i.workspace_id))),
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
revoke all on function public.ranna_record_incident(uuid,text,text),public.ranna_creator_overview(boolean,integer,integer,text,text) from public,anon,authenticated;
grant execute on function public.ranna_record_incident(uuid,text,text),public.ranna_creator_overview(boolean,integer,integer,text,text) to service_role;
