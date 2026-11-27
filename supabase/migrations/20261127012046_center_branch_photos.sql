-- One optimized photo per center or branch. Keep media outside operational
-- snapshots so workspace polling and the public directory only carry IDs.
create table public.ranna_center_photos (
  workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
  scope text not null check (scope in ('center','branch')),
  id uuid not null unique default gen_random_uuid(),
  image bytea not null check (
    octet_length(image) between 16 and 307200
    and substring(image from 1 for 4)=decode('52494646','hex')
    and substring(image from 9 for 4)=decode('57454250','hex')
  ),
  primary key (workspace_id,scope)
);
alter table public.ranna_center_photos enable row level security;
revoke all on public.ranna_center_photos from public,anon,authenticated;
grant select,insert,update,delete on public.ranna_center_photos to service_role;

create function public.ranna_save_center_photo(wid uuid, actor uuid, target_scope text, expected uuid, image_hex text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  bid uuid;
  actual uuid;
  saved uuid;
  target uuid;
begin
  if target_scope is null or target_scope not in ('center','branch') then raise exception 'Invalid photo scope'; end if;
  bid:=public.ranna_business_workspace(wid);
  target:=case when target_scope='center' then bid else wid end;
  perform 1 from public.ranna_workspaces
    where id=target and data#>>'{business,configured}'='true'
    and data#>>'{business,type}' in ('car_wash','car_detailing') for no key update;
  if not found then raise exception 'Location is unavailable'; end if;
  if not exists(select 1 from public.ranna_members m
    where m.workspace_id=bid and m.user_id=actor and m.role='owner' and m.revoked_at is null for share)
    then raise exception 'Owner access required'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled for share)
    then raise exception 'Location is unavailable'; end if;
  select id into actual from public.ranna_center_photos where workspace_id=target and scope=target_scope;
  if actual is distinct from expected then raise exception 'Photo changed'; end if;
  if image_hex is null then
    delete from public.ranna_center_photos where workspace_id=target and scope=target_scope;
    return null;
  end if;
  if length(image_hex)>614400 then raise exception 'Photo too large'; end if;
  insert into public.ranna_center_photos(workspace_id,scope,image)
    values(target,target_scope,decode(image_hex,'hex'))
    on conflict(workspace_id,scope) do update set id=excluded.id,image=excluded.image
    returning id into saved;
  return saved;
end $$;

-- A branch photo takes precedence over the photo shared by its business.
create function public.ranna_center_photo_refs(wids uuid[])
returns table(center_id uuid,photo_id uuid) language sql stable security invoker set search_path='' as $$
  select w.id,coalesce(branch.id,center.id)
  from public.ranna_workspaces w
  join public.ranna_business_plans p on p.workspace_id=coalesce(w.business_workspace_id,w.id)
  left join public.ranna_center_photos branch on branch.workspace_id=w.id and branch.scope='branch'
  left join public.ranna_center_photos center on center.workspace_id=p.workspace_id and center.scope='center'
  where w.id=any(wids) and coalesce(branch.id,center.id) is not null and p.access_enabled
    and w.data#>>'{business,configured}'='true'
    and w.data#>>'{business,type}' in ('car_wash','car_detailing')
    and not exists(select 1 from public.ranna_internal_workspaces i where i.workspace_id=p.workspace_id);
$$;

create function public.ranna_public_center_photo(photo_id uuid)
returns text language sql stable security invoker set search_path='' as $$
  select encode(photo.image,'base64')
  from public.ranna_center_photos photo
  join public.ranna_workspaces w on w.id=photo.workspace_id
  join public.ranna_business_plans p on p.workspace_id=coalesce(w.business_workspace_id,w.id)
  where photo.id=photo_id and p.access_enabled
    and w.data#>>'{business,configured}'='true'
    and w.data#>>'{business,type}' in ('car_wash','car_detailing')
    and not exists(select 1 from public.ranna_internal_workspaces i where i.workspace_id=p.workspace_id);
$$;

revoke all on function public.ranna_save_center_photo(uuid,uuid,text,uuid,text),
  public.ranna_center_photo_refs(uuid[]),public.ranna_public_center_photo(uuid) from public,anon,authenticated;
grant execute on function public.ranna_save_center_photo(uuid,uuid,text,uuid,text),
  public.ranna_center_photo_refs(uuid[]),public.ranna_public_center_photo(uuid) to service_role;
