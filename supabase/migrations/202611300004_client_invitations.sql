begin;

create schema if not exists planner_private;
revoke all on schema planner_private from public, anon, authenticated;

create table planner_private.client_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id text not null,
  token_hash bytea not null unique,
  code_hash bytea,
  label text not null,
  permissions text[] not null,
  access_days integer not null default 30 check (access_days in (1,7,30,90,365)),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  claimed_at timestamptz,
  status text not null default 'open' check (status in ('open','accepted','revoked')),
  changed_at timestamptz not null default now()
);
create index client_invitations_org_created on planner_private.client_invitations (organization_id, created_at desc);
alter table planner_private.client_invitations enable row level security;
revoke all on planner_private.client_invitations from public, anon, authenticated;

create table planner_private.client_sessions (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references planner_private.client_invitations(id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index client_sessions_invitation on planner_private.client_sessions (invitation_id, expires_at desc);
alter table planner_private.client_sessions enable row level security;
revoke all on planner_private.client_sessions from public, anon, authenticated;

create function planner_private.require_org_owner(p_org uuid)
returns void language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_role(p_org,array['owner']::public.organization_role[])
    or not exists (select 1 from public.organizations where id=p_org and deleted_at is null) then
    raise exception 'ORGANIZATION_OWNER_REQUIRED' using errcode='42501';
  end if;
end;
$$;

create function planner_private.client_projects(p_org uuid)
returns table(id text,name text) language sql stable set search_path = '' as $$
  select distinct on (project->>'id') project->>'id', project->>'name'
  from public.workspace_snapshots s
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(s.payload #> '{state,projects}')='array'
      then s.payload #> '{state,projects}' else '[]'::jsonb end
  ) as p(project)
  where s.organization_id=p_org and project->>'orgId'=s.payload->>'organizationId'
    and project->>'archived' is distinct from 'true'
    and length(project->>'id') between 1 and 200 and nullif(project->>'name','') is not null
  order by project->>'id', project->>'name';
$$;

create function planner_private.client_permissions(p_permissions text[])
returns text[] language plpgsql immutable set search_path = '' as $$
begin
  if not coalesce(cardinality(p_permissions) between 1 and 5,false)
    or not p_permissions <@ array['projects','shoots','content','publications','comments'] then
    raise exception 'SELECT_CLIENT_PERMISSIONS';
  end if;
  return array(select distinct unnest(p_permissions));
end;
$$;

create function planner_private.client_project_data(p_state jsonb,p_project text,p_permissions text[])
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
      select coalesce(jsonb_agg(case
        when 'publications'=any(p_permissions) and 'comments'=any(p_permissions) then x
        when 'publications'=any(p_permissions) then x - 'approval' - 'approvalNote'
        when 'comments'=any(p_permissions) then x - 'variants'
        else x - 'variants' - 'approval' - 'approvalNote'
      end order by x->>'title'),'[]'::jsonb)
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

create function public.client_create_invitation(
  p_org uuid,p_project text,p_label text,p_permissions text[],p_with_code boolean,p_access_days integer default 30
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  secret text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  access_code text;
  invitation planner_private.client_invitations;
begin
  perform planner_private.require_org_owner(p_org);
  if p_access_days is null or p_access_days not in (1,7,30,90,365) then raise exception 'INVALID_ACCESS_DURATION'; end if;
  if not exists (select 1 from planner_private.client_projects(p_org) where id=p_project) then
    raise exception 'PROJECT_UNAVAILABLE';
  end if;
  if p_with_code is true then access_code := upper(left(replace(gen_random_uuid()::text,'-',''),16)); end if;
  insert into planner_private.client_invitations(organization_id,project_id,token_hash,code_hash,label,permissions,access_days)
  values(p_org,p_project,sha256(convert_to(secret,'UTF8')),
    case when access_code is null then null else sha256(convert_to(secret || ':' || access_code,'UTF8')) end,
    left(trim(coalesce(p_label,'')),120),planner_private.client_permissions(p_permissions),p_access_days)
  returning * into invitation;
  return jsonb_build_object('token',secret,'code',access_code,'expires_at',invitation.expires_at,'access_days',invitation.access_days);
end;
$$;

create function public.client_list_invitations(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare entries jsonb; projects jsonb;
begin
  perform planner_private.require_org_owner(p_org);
  select coalesce(jsonb_agg(to_jsonb(p) order by p.name,p.id),'[]'::jsonb)
    into projects from planner_private.client_projects(p_org) p;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id),'[]'::jsonb)
    into entries from (
      select i.id,i.label,p.name as project,i.permissions,i.created_at,i.expires_at,i.access_days,
        i.code_hash is not null as with_code,
        case
          when i.status='open' and i.expires_at<=now() then 'expired'
          when i.status='accepted' and cs.expires_at<=now() then 'expired'
          else i.status
        end as status,
        cs.expires_at as access_expires_at,
        i.claimed_at
      from planner_private.client_invitations i
      left join planner_private.client_projects(p_org) p on p.id=i.project_id
      left join planner_private.client_sessions cs on cs.invitation_id=i.id
      where i.organization_id=p_org
    ) q;
  return jsonb_build_object('invitations',entries,'projects',projects);
end;
$$;

create function public.client_update_invitation(p_org uuid,p_id uuid,p_permissions text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform planner_private.require_org_owner(p_org);
  update planner_private.client_invitations i set permissions=planner_private.client_permissions(p_permissions),changed_at=now()
  where i.organization_id=p_org and i.id=p_id and (i.status='accepted' or (i.status='open' and i.expires_at>now()));
  if not found then raise exception 'INVITATION_UNAVAILABLE'; end if;
end;
$$;

create function public.client_revoke_invitation(p_org uuid,p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform planner_private.require_org_owner(p_org);
  update planner_private.client_invitations i set status='revoked',changed_at=now()
  where i.organization_id=p_org and i.id=p_id and i.status in ('open','accepted');
  if not found then raise exception 'INVITATION_UNAVAILABLE'; end if;
end;
$$;

create function public.client_claim_invitation(p_token text,p_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  secret text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  invitation planner_private.client_invitations;
  session_expiration timestamptz;
  clean_code text := upper(regexp_replace(coalesce(p_code,''),'[[:space:]-]','','g'));
begin
  if not coalesce(p_token ~ '^[0-9a-f]{64}$',false) then raise exception 'INVITATION_UNAVAILABLE'; end if;
  select i.* into invitation from planner_private.client_invitations i
  join public.organizations o on o.id=i.organization_id and o.deleted_at is null
  where i.token_hash=sha256(convert_to(p_token,'UTF8')) for update of i;
  if not found or invitation.status<>'open' or invitation.expires_at<=now()
    or not exists (select 1 from planner_private.client_projects(invitation.organization_id) p where p.id=invitation.project_id) then
    raise exception 'INVITATION_UNAVAILABLE';
  end if;
  if invitation.code_hash is not null then
    if clean_code='' then raise exception 'INVITATION_CODE_REQUIRED'; end if;
    if clean_code !~ '^[0-9A-F]{16}$' or invitation.code_hash<>sha256(convert_to(p_token || ':' || clean_code,'UTF8')) then
      raise exception 'INVITATION_CODE_INVALID';
    end if;
  end if;
  update planner_private.client_invitations set status='accepted',claimed_at=now(),changed_at=now() where id=invitation.id;
  insert into planner_private.client_sessions(invitation_id,token_hash,expires_at)
    values(invitation.id,sha256(convert_to(secret,'UTF8')),now()+make_interval(days=>invitation.access_days))
    returning expires_at into session_expiration;
  return jsonb_build_object('session',secret,'expires_at',session_expiration);
end;
$$;

create function public.client_portal_data(p_sessions text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if coalesce(cardinality(p_sessions),0)>50 then raise exception 'TOO_MANY_CLIENT_SESSIONS'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'organization',o.name,'project',p.name,'permissions',i.permissions,'expires_at',cs.expires_at,
    'data',planner_private.client_project_data(s.payload->'state',i.project_id,i.permissions)
  ) order by o.name,p.name,i.id),'[]'::jsonb) into result
  from unnest(coalesce(p_sessions,'{}'::text[])) supplied(token)
  join planner_private.client_sessions cs on supplied.token ~ '^[0-9a-f]{64}$'
    and cs.token_hash=sha256(convert_to(supplied.token,'UTF8')) and cs.expires_at>now()
  join planner_private.client_invitations i on i.id=cs.invitation_id and i.status='accepted'
  join public.organizations o on o.id=i.organization_id and o.deleted_at is null
  join lateral planner_private.client_projects(i.organization_id) p on p.id=i.project_id
  join public.workspace_snapshots s on s.organization_id=i.organization_id;
  return result;
end;
$$;

create function public.client_close_session(p_session text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_session ~ '^[0-9a-f]{64}$',false) then
    delete from planner_private.client_sessions where token_hash=sha256(convert_to(p_session,'UTF8'));
  end if;
end;
$$;

revoke all on function public.client_create_invitation(uuid,text,text,text[],boolean,integer),
  public.client_list_invitations(uuid),public.client_update_invitation(uuid,uuid,text[]),
  public.client_revoke_invitation(uuid,uuid) from public,anon;
grant execute on function public.client_create_invitation(uuid,text,text,text[],boolean,integer),
  public.client_list_invitations(uuid),public.client_update_invitation(uuid,uuid,text[]),
  public.client_revoke_invitation(uuid,uuid) to authenticated;

revoke all on function public.client_claim_invitation(text,text),public.client_portal_data(text[]),public.client_close_session(text)
  from public,anon,authenticated;
grant execute on function public.client_claim_invitation(text,text),public.client_portal_data(text[]),public.client_close_session(text)
  to anon,authenticated;

commit;

