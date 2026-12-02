begin;

create or replace function planner_private.client_project_data(p_state jsonb,p_project text,p_permissions text[])
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'project',case when 'projects'=any(p_permissions) then (
      select jsonb_build_object('id',x->'id','name',x->'name','description',x->'description',
        'color',x->'color','stage',x->'stage','startDate',x->'startDate','endDate',x->'endDate')
      from jsonb_array_elements(case when jsonb_typeof(p_state->'projects')='array'
        then p_state->'projects' else '[]'::jsonb end) as rows(x)
      where x->>'id'=p_project limit 1
    ) else null end,
    'shoots',case when 'shoots'=any(p_permissions) then (
      select coalesce(jsonb_agg(x order by x->>'date',x->>'title'),'[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(p_state->'shoots')='array'
        then p_state->'shoots' else '[]'::jsonb end) as rows(x) where x->>'projId'=p_project
    ) else '[]'::jsonb end,
    'tasks',case when 'shoots'=any(p_permissions) then (
      select coalesce(jsonb_agg(x order by x->>'date',x->>'text'),'[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(p_state->'tasks')='array'
        then p_state->'tasks' else '[]'::jsonb end) as rows(x) where x->>'projId'=p_project
    ) else '[]'::jsonb end,
    'topics',case when 'content'=any(p_permissions) then (
      select coalesce(jsonb_agg(
        (case when 'publications'=any(p_permissions) and 'comments'=any(p_permissions) then x
          when 'publications'=any(p_permissions) then x - 'approval' - 'approvalNote'
          when 'comments'=any(p_permissions) then x - 'variants'
          else x - 'variants' - 'approval' - 'approvalNote' end)
        - case when 'shoots'=any(p_permissions) then '{}'::text[] else array['scenes'] end
        order by x->>'title'),'[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(p_state #> '{planner,topics}')='array'
        then p_state #> '{planner,topics}' else '[]'::jsonb end) as rows(x) where x->>'projId'=p_project
    ) else '[]'::jsonb end,
    'works',case when 'content'=any(p_permissions) then (
      select coalesce(jsonb_agg(x order by x->>'name'),'[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(p_state #> '{planner,works}')='array'
        then p_state #> '{planner,works}' else '[]'::jsonb end) as rows(x) where x->>'projId'=p_project
    ) else '[]'::jsonb end,
    'posts',case when 'publications'=any(p_permissions) then (
      select coalesce(jsonb_agg(x order by x->>'date',x->>'title'),'[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(p_state->'posts')='array'
        then p_state->'posts' else '[]'::jsonb end) as rows(x) where x->>'projId'=p_project
    ) else '[]'::jsonb end,
    'publicationVariants',case when 'publications'=any(p_permissions) then (
      select coalesce(jsonb_agg(jsonb_build_object('topic',topic->>'title','variants',topic->'variants')),'[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(p_state #> '{planner,topics}')='array'
        then p_state #> '{planner,topics}' else '[]'::jsonb end) as rows(topic)
      where topic->>'projId'=p_project and jsonb_typeof(topic->'variants')='array'
        and jsonb_array_length(case when jsonb_typeof(topic->'variants')='array'
          then topic->'variants' else '[]'::jsonb end)>0
    ) else '[]'::jsonb end,
    'approvals',case when 'comments'=any(p_permissions) then (
      select coalesce(jsonb_agg(jsonb_build_object('topic',x->>'title','status',x->>'approval','note',x->>'approvalNote')
        order by x->>'title'),'[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(p_state #> '{planner,topics}')='array'
        then p_state #> '{planner,topics}' else '[]'::jsonb end) as rows(x)
      where x->>'projId'=p_project and (nullif(x->>'approvalNote','') is not null or nullif(x->>'approval','') is not null)
    ) else '[]'::jsonb end
  );
$$;

create or replace function public.client_portal_data(p_sessions text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if coalesce(cardinality(p_sessions),0)>50 then raise exception 'TOO_MANY_CLIENT_SESSIONS'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'organization',o.name,
    'owner_name',nullif(s.payload #>> '{state,profile,name}',''),
    'project_id',p.id,
    'project',p.name,
    'scope',i.scope,
    'permissions',i.permissions,
    'expires_at',cs.expires_at,
    'data',
      planner_private.client_project_data(s.payload->'state',p.id,i.permissions)
      || jsonb_build_object(
        'project',case when 'projects'=any(i.permissions) then
          coalesce(planner_private.client_project_data(s.payload->'state',p.id,i.permissions)->'project','{}'::jsonb)
          || jsonb_build_object('coverFileId',(
            select project->'coverFileId'
            from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,projects}')='array'
              then s.payload #> '{state,projects}' else '[]'::jsonb end) as rows(project)
            where project->>'id'=p.id limit 1
          ))
          else null end,
        'files',case when i.permissions && array['projects','shoots','content','publications'] then (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id',file->'id','name',file->'name','type',file->'type','projId',file->'projId',
            'topicId',file->'topicId','stage',file->'stage','storagePath',file->'storagePath'
          ) order by file->>'name'),'[]'::jsonb)
          from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,files}')='array'
            then s.payload #> '{state,files}' else '[]'::jsonb end) as rows(file)
          where file->>'projId'=p.id and lower(coalesce(file->>'type','')) like 'image/%'
            and (
              ('projects'=any(i.permissions) and file->>'id'=coalesce((
                select project->>'coverFileId'
                from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,projects}')='array'
                  then s.payload #> '{state,projects}' else '[]'::jsonb end) as rows(project)
                where project->>'id'=p.id limit 1
              ),''))
              or ('content'=any(i.permissions) and exists (
                select 1 from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,planner,topics}')='array'
                  then s.payload #> '{state,planner,topics}' else '[]'::jsonb end) as rows(topic)
                where topic->>'id'=file->>'topicId' and topic->>'projId'=p.id
              ))
              or ('publications'=any(i.permissions) and exists (
                select 1 from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,planner,topics}')='array'
                  then s.payload #> '{state,planner,topics}' else '[]'::jsonb end) as rows(topic)
                where topic->>'id'=file->>'topicId' and topic->>'projId'=p.id
              ))
              or ('shoots'=any(i.permissions) and nullif(file->>'stage','') is not null and exists (
                select 1 from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,planner,topics}')='array'
                  then s.payload #> '{state,planner,topics}' else '[]'::jsonb end) as rows(topic)
                where topic->>'id'=file->>'topicId' and topic->>'projId'=p.id
                  and jsonb_typeof(topic->'scenes')='array' and jsonb_array_length(topic->'scenes')>0
              ))
            )
        ) else '[]'::jsonb end,
        'portfolio',case when 'projects'=any(i.permissions) then (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id',item->'id','name',item->'name','projId',item->'projId','catId',item->'catId',
            'link',item->'link','description',item->'description','fileId',item->'fileId'
          ) order by item->>'name'),'[]'::jsonb)
          from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,portfolio}')='array'
            then s.payload #> '{state,portfolio}' else '[]'::jsonb end) as rows(item)
          where item->>'projId'=p.id
        ) else '[]'::jsonb end,
        'socials',case when 'publications'=any(i.permissions) then coalesce(s.payload #> '{state,socials}','[]'::jsonb) else '[]'::jsonb end,
        'rubrics',case when 'publications'=any(i.permissions) then coalesce(s.payload #> '{state,rubrics}','[]'::jsonb) else '[]'::jsonb end,
        'statuses',case when 'publications'=any(i.permissions) then coalesce(s.payload #> '{state,statuses}','[]'::jsonb) else '[]'::jsonb end,
        'portCats',case when 'projects'=any(i.permissions) then coalesce(s.payload #> '{state,portCats}','[]'::jsonb) else '[]'::jsonb end
      )
  ) order by o.name,p.name,i.id),'[]'::jsonb) into result
  from unnest(coalesce(p_sessions,'{}'::text[])) supplied(token)
  join planner_private.client_sessions cs on supplied.token ~ '^[0-9a-f]{64}$'
    and cs.token_hash=sha256(convert_to(supplied.token,'UTF8')) and cs.expires_at>now()
  join planner_private.client_invitations i on i.id=cs.invitation_id and i.status='accepted'
  join public.organizations o on o.id=i.organization_id and o.deleted_at is null
  join lateral planner_private.client_projects(i.organization_id) p
    on i.scope='organization' or p.id=i.project_id
  join public.workspace_snapshots s on s.organization_id=i.organization_id;
  return result;
end;
$$;

create or replace function public.client_can_read_project_media(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from planner_private.client_sessions cs
    join planner_private.client_invitations i on i.id=cs.invitation_id and i.status='accepted'
    join public.workspace_snapshots s on s.organization_id=i.organization_id
    where coalesce(current_setting('request.headers',true)::jsonb->>'x-client-session','') ~ '^[0-9a-f]{64}$'
      and cs.token_hash=sha256(convert_to(current_setting('request.headers',true)::jsonb->>'x-client-session','UTF8'))
      and cs.expires_at>now()
      and i.organization_id::text=split_part(p_name,'/',1)
      and exists (
        select 1 from planner_private.client_projects(i.organization_id) p
        where p.id=split_part(p_name,'/',2)
          and (i.scope='organization' or i.project_id=p.id)
      )
      and exists (
        select 1
        from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,files}')='array'
          then s.payload #> '{state,files}' else '[]'::jsonb end) as rows(file)
        where file->>'id'=split_part(p_name,'/',3)
          and file->>'projId'=split_part(p_name,'/',2)
          and lower(coalesce(file->>'type','')) like 'image/%'
          and (
            ('projects'=any(i.permissions) and exists (
              select 1 from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,projects}')='array'
                then s.payload #> '{state,projects}' else '[]'::jsonb end) as rows(project)
              where project->>'id'=split_part(p_name,'/',2)
                and project->>'coverFileId'=file->>'id'
            ))
            or ('content'=any(i.permissions) and nullif(file->>'topicId','') is not null and exists (
              select 1 from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,planner,topics}')='array'
                then s.payload #> '{state,planner,topics}' else '[]'::jsonb end) as rows(topic)
              where topic->>'id'=file->>'topicId' and topic->>'projId'=split_part(p_name,'/',2)
            ))
            or ('publications'=any(i.permissions) and nullif(file->>'topicId','') is not null and exists (
              select 1 from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,planner,topics}')='array'
                then s.payload #> '{state,planner,topics}' else '[]'::jsonb end) as rows(topic)
              where topic->>'id'=file->>'topicId' and topic->>'projId'=split_part(p_name,'/',2)
            ))
            or ('shoots'=any(i.permissions) and nullif(file->>'topicId','') is not null
              and nullif(file->>'stage','') is not null and exists (
                select 1 from jsonb_array_elements(case when jsonb_typeof(s.payload #> '{state,planner,topics}')='array'
                  then s.payload #> '{state,planner,topics}' else '[]'::jsonb end) as rows(topic)
                where topic->>'id'=file->>'topicId' and topic->>'projId'=split_part(p_name,'/',2)
                  and jsonb_typeof(topic->'scenes')='array' and jsonb_array_length(topic->'scenes')>0
              ))
          )
      )
  );
$$;

revoke all on function public.client_can_read_project_media(text) from public;
grant execute on function public.client_can_read_project_media(text) to anon,authenticated;
drop policy if exists client_invitation_media_read on storage.objects;
create policy client_invitation_media_read on storage.objects
  for select to anon,authenticated
  using (bucket_id='project-media' and public.client_can_read_project_media(name));

commit;

