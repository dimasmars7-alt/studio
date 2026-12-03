begin;

create or replace function public.project_catalog_entities(p_organization_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'organization',coalesce((select name from public.organizations where id=p_organization_id),'') ,
    'projects',coalesce((select jsonb_agg(jsonb_build_object(
      'name',left(coalesce(p.name,''),240),
      'description',left(coalesce(p.description,''),600),
      'topics',coalesce((select jsonb_agg(jsonb_build_object('title',left(coalesce(t.title,''),240)) order by t.title) from public.topics t where t.organization_id=p_organization_id and t.project_id=p.id and t.deleted_at is null and coalesce(t.title,'')<>''),'[]'::jsonb)
    ) order by p.name) from public.projects p where p.organization_id=p_organization_id and p.deleted_at is null and not p.archived and coalesce(p.name,'')<>''),'[]'::jsonb)
  );
$$;

create or replace function public.publish_organization_catalog(p_organization_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare token uuid;
begin
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;
  if not exists(select 1 from public.projects where organization_id=p_organization_id and deleted_at is null) then raise exception 'SYNC_REQUIRED'; end if;
  insert into public.public_catalogs(organization_id,payload,is_published)
    values(p_organization_id,public.project_catalog_entities(p_organization_id),true)
    on conflict(organization_id) do update set payload=excluded.payload,is_published=true,updated_at=now()
    returning share_token into token;
  return token;
end;
$$;

create or replace function public.refresh_public_catalog_entities()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.public_catalogs set payload=public.project_catalog_entities(coalesce(new.organization_id,old.organization_id)),updated_at=now()
  where organization_id=coalesce(new.organization_id,old.organization_id) and is_published=true;
  return coalesce(new,old);
end;
$$;

drop trigger if exists projects_public_catalog_entities on public.projects;
create trigger projects_public_catalog_entities after insert or update or delete on public.projects for each row execute function public.refresh_public_catalog_entities();
drop trigger if exists topics_public_catalog_entities on public.topics;
create trigger topics_public_catalog_entities after insert or update or delete on public.topics for each row execute function public.refresh_public_catalog_entities();

revoke all on function public.project_catalog_entities(uuid),public.refresh_public_catalog_entities() from public,anon,authenticated;
grant execute on function public.publish_organization_catalog(uuid) to authenticated;

commit;
