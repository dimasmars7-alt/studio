begin;

-- Client invitations keep project_id as text for compatibility with local
-- planner IDs. Entity tables are the source for all client-facing reads.
create or replace function planner_private.client_projects(p_org uuid)
returns table(id text,name text) language sql stable set search_path = '' as $$
  select p.id::text, p.name
  from public.projects p
  where p.organization_id=p_org and p.deleted_at is null and not p.archived
  order by p.name, p.id;
$$;

create or replace function planner_private.client_project_entity_data(p_org uuid,p_project text,p_permissions text[])
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'project',case when 'projects'=any(p_permissions) then coalesce((
      select nullif(p.app_data,'{}'::jsonb) || jsonb_build_object('id',p.id::text,'name',p.name,'description',p.description,'color',p.color,'stage',p.stage,'startDate',p.start_date,'endDate',p.target_end_date)
      from public.projects p where p.organization_id=p_org and p.id::text=p_project and p.deleted_at is null limit 1
    ),'{}'::jsonb) else null end,
    'shoots',case when 'shoots'=any(p_permissions) then coalesce((
      select jsonb_agg(coalesce(nullif(s.app_data,'{}'::jsonb),jsonb_build_object('id',s.id::text,'title',s.title,'date',s.shoot_date,'deadline',s.deadline,'status',s.status,'projId',p_project)) order by s.shoot_date,s.position)
      from public.scenes s where s.organization_id=p_org and s.topic_id in (select t.id from public.topics t where t.organization_id=p_org and t.project_id::text=p_project and t.deleted_at is null) and s.deleted_at is null
    ),'[]'::jsonb) else '[]'::jsonb end,
    'tasks','[]'::jsonb,
    'files',case when 'projects'=any(p_permissions) or 'shoots'=any(p_permissions) or 'content'=any(p_permissions) or 'publications'=any(p_permissions) then coalesce((
      select jsonb_agg(jsonb_build_object('id',m.id::text,'name',m.original_name,'type',m.mime_type,'projId',p_project,'topicId',m.topic_id::text,'stage',coalesce(m.app_data->>'stage',''),'storagePath',m.storage_path) order by m.original_name)
      from public.media_assets m where m.organization_id=p_org and m.project_id::text=p_project and m.deleted_at is null
    ),'[]'::jsonb) else '[]'::jsonb end,
    'topics',case when 'content'=any(p_permissions) then coalesce((
      select jsonb_agg(
        case when 'publications'=any(p_permissions) and 'comments'=any(p_permissions) then x
          when 'publications'=any(p_permissions) then x-'approval'-'approvalNote'
          when 'comments'=any(p_permissions) then x-'variants'
          else x-'variants'-'approval'-'approvalNote' end
        order by x->>'title'
      ) from (select coalesce(nullif(t.app_data,'{}'::jsonb),jsonb_build_object('id',t.id::text,'projId',p_project,'title',t.title,'script',t.script,'rubric',t.rubric,'scenes','[]'::jsonb,'variants','[]'::jsonb,'preparation','[]'::jsonb)) x
        from public.topics t where t.organization_id=p_org and t.project_id::text=p_project and t.deleted_at is null) rows
    ),'[]'::jsonb) else '[]'::jsonb end,
    'works',case when 'content'=any(p_permissions) then coalesce((select jsonb_agg(coalesce(nullif(w.app_data,'{}'::jsonb),jsonb_build_object('id',w.id::text,'projId',p_project,'name',w.name,'description',w.description,'status',w.status)) order by w.name) from public.project_works w where w.organization_id=p_org and w.project_id::text=p_project and w.deleted_at is null),'[]'::jsonb) else '[]'::jsonb end,
    'posts','[]'::jsonb,
    'publicationVariants',case when 'publications'=any(p_permissions) then coalesce((select jsonb_agg(jsonb_build_object('topic',t.title,'variants',coalesce(t.app_data->'variants','[]'::jsonb)) order by t.title) from public.topics t where t.organization_id=p_org and t.project_id::text=p_project and t.deleted_at is null and jsonb_array_length(coalesce(t.app_data->'variants','[]'::jsonb))>0),'[]'::jsonb) else '[]'::jsonb end,
    'approvals',case when 'comments'=any(p_permissions) then coalesce((select jsonb_agg(jsonb_build_object('topic',t.title,'status',coalesce(t.app_data->>'approval',t.approval_status::text),'note',coalesce(t.app_data->>'approvalNote',t.approval_note)) order by t.title) from public.topics t where t.organization_id=p_org and t.project_id::text=p_project and t.deleted_at is null and (nullif(t.app_data->>'approvalNote','') is not null or t.approval_status::text<>'draft')),'[]'::jsonb) else '[]'::jsonb end
  );
$$;

create or replace function public.client_portal_data(p_sessions text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if coalesce(cardinality(p_sessions),0)>50 then raise exception 'TOO_MANY_CLIENT_SESSIONS'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'organization',o.name,'owner_name',null,'project_id',p.id::text,'project',p.name,'scope',i.scope,'permissions',i.permissions,'expires_at',cs.expires_at,
    'data',planner_private.client_project_entity_data(i.organization_id,p.id::text,i.permissions)
  ) order by o.name,p.name,i.id),'[]'::jsonb) into result
  from unnest(coalesce(p_sessions,'{}'::text[])) supplied(token)
  join planner_private.client_sessions cs on supplied.token ~ '^[0-9a-f]{64}$' and cs.token_hash=sha256(convert_to(supplied.token,'UTF8')) and cs.expires_at>now()
  join planner_private.client_invitations i on i.id=cs.invitation_id and i.status='accepted'
  join public.organizations o on o.id=i.organization_id and o.deleted_at is null
  join public.projects p on p.organization_id=i.organization_id and p.deleted_at is null and not p.archived and (i.scope='organization' or p.id::text=i.project_id);
  return result;
end;
$$;

create or replace function public.client_can_read_project_media(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from planner_private.client_sessions cs
    join planner_private.client_invitations i on i.id=cs.invitation_id and i.status='accepted'
    join public.media_assets m on m.organization_id=i.organization_id and m.storage_path=p_name and m.deleted_at is null
    join public.projects p on p.id=m.project_id and p.organization_id=i.organization_id and p.deleted_at is null
    where coalesce(current_setting('request.headers',true)::jsonb->>'x-client-session','') ~ '^[0-9a-f]{64}$'
      and cs.token_hash=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-client-session','UTF8')) and cs.expires_at>now()
      and (i.scope='organization' or i.project_id=p.id::text)
      and ((('projects'=any(i.permissions)) and m.id::text=coalesce(p.app_data->>'coverFileId','')) or ('content'=any(i.permissions) and m.topic_id is not null) or ('publications'=any(i.permissions) and m.publication_variant_id is not null) or ('shoots'=any(i.permissions) and m.scene_id is not null));
$$;

drop policy if exists client_invitation_media_read on storage.objects;
create policy client_invitation_media_read on storage.objects for select to anon,authenticated using (bucket_id='project-media' and public.client_can_read_project_media(name));

commit;

