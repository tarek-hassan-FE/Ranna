-- Server-only directory, verified reviews and account-bound live-queue bookings.
create table public.ranna_queue_bookings (
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 guest_id uuid not null, customer_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(workspace_id,guest_id)
);
create index ranna_queue_bookings_customer on public.ranna_queue_bookings(customer_id,created_at desc);
create table public.ranna_center_reviews (
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 customer_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('guest','ticket')), visit_id uuid not null,
 rating integer not null check(rating between 1 and 5), comment text not null default '' check(length(comment)<=500),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(workspace_id,customer_id),unique(workspace_id,kind,visit_id)
);
alter table public.ranna_queue_bookings enable row level security;
alter table public.ranna_center_reviews enable row level security;
revoke all on public.ranna_queue_bookings,public.ranna_center_reviews from public,anon,authenticated;
grant select,insert on public.ranna_queue_bookings to service_role;
grant select,insert,update,delete on public.ranna_center_reviews to service_role;

-- This is an internal service-only RPC. The route applies the explicit public
-- projection before responding; data never goes directly to a browser client.
create function public.ranna_discover_centers(search_text text default '',page_number integer default 1,center_id uuid default null)
returns jsonb language sql stable set search_path='' as $$
 with centers as (
 select w.id,w.data,p.selected_plan,p.access_mode,p.trial_ends_at,
 (select round(avg(r.rating),1) from public.ranna_center_reviews r where r.workspace_id=w.id) rating,
 (select count(*) from public.ranna_center_reviews r where r.workspace_id=w.id) review_count
 from public.ranna_workspaces w join public.ranna_business_plans p on p.workspace_id=w.id
 where p.access_enabled and w.data#>>'{business,configured}'='true'
 and w.data#>>'{business,type}' in ('car_wash','car_detailing')
 and not exists(select 1 from public.ranna_internal_workspaces i where i.workspace_id=w.id)
 and (center_id is null or w.id=center_id)
 and position(lower(left(search_text,80)) in lower(coalesce(w.data#>>'{business,name}','')||' '||coalesce(w.data#>>'{business,nameAr}','')||' '||coalesce(w.data#>>'{business,branch}','')))>0
 ), page as (select * from centers order by lower(data#>>'{business,name}'),id limit 12 offset (greatest(1,least(page_number,100000))-1)*12)
 select jsonb_build_object('total',(select count(*) from centers),'items',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('reviews',case when center_id is null then '[]'::jsonb else
 (select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) from (select rating,comment,created_at as "createdAt" from public.ranna_center_reviews where workspace_id=p.id order by created_at desc,customer_id limit 10) r) end)) from page p),'[]'::jsonb));
$$;

-- Runs the normal CAS, plan/usage/access guards, archive, ledger and outbox
-- transaction, then binds the resulting guest to the verified account atomically.
create function public.ranna_book_queue(wid uuid,expected_version bigint,next_data jsonb,rid uuid,actor_id text,action_name text,event jsonb,booking_customer uuid)
returns jsonb language plpgsql set search_path='' as $$
declare current_data jsonb;existing uuid;saved boolean;entry jsonb;
begin
 if not ranna_private.trial_identity_matches(booking_customer,null,true) then raise exception 'Verified customer required'; end if;
 select data into strict current_data from public.ranna_workspaces where id=wid for update;
 if exists(select 1 from public.ranna_internal_workspaces where workspace_id=wid) then raise exception 'Center unavailable'; end if;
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

create function public.ranna_save_center_review(wid uuid,reviewer uuid,visit_kind text,visit uuid,score integer,review_text text)
returns void language plpgsql set search_path='' as $$
declare entry jsonb;w jsonb;
begin
 if not ranna_private.trial_identity_matches(reviewer,null,true) then raise exception 'Verified customer required'; end if;
 select data into strict w from public.ranna_workspaces where id=wid for share;
 if not exists(select 1 from public.ranna_business_plans where workspace_id=wid and access_enabled) or exists(select 1 from public.ranna_internal_workspaces where workspace_id=wid)
 or w#>>'{business,configured}'<>'true' or w#>>'{business,type}' not in ('car_wash','car_detailing') then raise exception 'Center unavailable'; end if;
 if visit_kind not in ('guest','ticket') then raise exception 'Invalid visit'; end if;
 select value into entry from jsonb_array_elements(w->case when visit_kind='guest' then 'guests' else 'tickets' end) where value->>'id'=visit::text;
 if entry is null then select data into entry from public.ranna_ticket_archive where workspace_id=wid and kind=visit_kind and id=visit; end if;
 if entry is null or entry->>'status' not in ('completed','collected','seated') then raise exception 'Completed visit required'; end if;
 -- A service ticket and its queue guest represent the same physical visit.
 if visit_kind='ticket' and entry->>'guestId' is not null then visit_kind:='guest';visit:=(entry->>'guestId')::uuid;end if;
 if exists(select 1 from public.ranna_queue_bookings where workspace_id=wid and guest_id=visit and customer_id<>reviewer) then raise exception 'Visit belongs to another account'; end if;
 if exists(select 1 from public.ranna_members m where m.workspace_id=wid and m.revoked_at is null and ranna_private.trial_identity_matches(reviewer,m.email,true)) then raise exception 'Team cannot review own center'; end if;
 insert into public.ranna_center_reviews(workspace_id,customer_id,kind,visit_id,rating,comment) values(wid,reviewer,visit_kind,visit,score,trim(review_text))
 on conflict(workspace_id,customer_id) do update set rating=excluded.rating,comment=excluded.comment,updated_at=now();
end $$;
revoke all on function public.ranna_discover_centers(text,integer,uuid),public.ranna_book_queue(uuid,bigint,jsonb,uuid,text,text,jsonb,uuid),public.ranna_save_center_review(uuid,uuid,text,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.ranna_discover_centers(text,integer,uuid),public.ranna_book_queue(uuid,bigint,jsonb,uuid,text,text,jsonb,uuid),public.ranna_save_center_review(uuid,uuid,text,uuid,integer,text) to service_role;
