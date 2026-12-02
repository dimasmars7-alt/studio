begin;

create table planner_private.google_client_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id text not null,
  token_hash bytea not null unique,
  code_hash bytea,
  label text not null,
  permissions text[] not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  applicant_id uuid references auth.users(id) on delete set null,
  status text not null default 'open' check (status in ('open','accepted','revoked')),
  changed_at timestamptz not null default now()
);
create index on planner_private.google_client_invitations (organization_id, created_at desc);
create index on planner_private.google_client_invitations (applicant_id, status);
create unique index google_one_access_per_project
  on planner_private.google_client_invitations (organization_id, project_id, applicant_id)
  where status='accepted';
alter table planner_private.google_client_invitations enable row level security;
revoke all on planner_private.google_client_invitations from public, anon, authenticated;

create function planner_private.google_owner(p_org uuid)
returns void language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_role(p_org,array['owner']::public.organization_role[])
    or not exists (select 1 from public.organizations where id=p_org and deleted_at is null) then
    raise exception 'ORGANIZATION_OWNER_REQUIRED' using errcode='42501';
  end if;
end;
$$;

-- Project IDs come from the organization snapshot used by the planner.
create function planner_private.google_projects(p_org uuid)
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

create function planner_private.google_permissions(p_permissions text[])
returns text[] language plpgsql immutable set search_path = '' as $$
begin
  if not coalesce(cardinality(p_permissions) between 1 and 5,false)
    or not p_permissions <@ array['projects','shoots','content','publications','comments'] then
    raise exception 'SELECT_CLIENT_PERMISSIONS';
  end if;
  return array(select distinct unnest(p_permissions));
end;
$$;

create function public.google_create_invitation(
  p_org uuid,p_project text,p_label text,p_permissions text[],p_with_code boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  secret text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  access_code text;
  invitation planner_private.google_client_invitations;
begin
  perform planner_private.google_owner(p_org);
  if not exists (select 1 from planner_private.google_projects(p_org) where id=p_project) then
    raise exception 'PROJECT_UNAVAILABLE';
  end if;
  if p_with_code is true then
    access_code := upper(left(replace(gen_random_uuid()::text,'-',''),12));
  end if;
  insert into planner_private.google_client_invitations(organization_id,project_id,token_hash,code_hash,label,permissions)
  values(p_org,p_project,sha256(convert_to(secret,'UTF8')),
    sha256(convert_to(secret || ':' || access_code,'UTF8')),
    left(trim(coalesce(p_label,'')),120),planner_private.google_permissions(p_permissions))
  returning * into invitation;
  return jsonb_build_object('token',secret,'code',access_code,'expires_at',invitation.expires_at);
end;
$$;

create function public.google_list_invitations(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  entries jsonb;
  projects jsonb;
begin
  perform planner_private.google_owner(p_org);
  select jsonb_agg(to_jsonb(p) order by p.name,p.id) into projects from planner_private.google_projects(p_org) p;
  select jsonb_agg(to_jsonb(row_data) order by row_data.created_at desc,row_data.id) into entries from (
    select i.id,i.label,p.name as project,i.permissions,i.created_at,i.expires_at,i.code_hash is not null as with_code,
      case when i.status='open' and i.expires_at<=now() then 'expired' else i.status end as status,
      identity_row.identity_data->>'name' as google_name,
      identity_row.identity_data->>'email' as email
    from planner_private.google_client_invitations i
    left join planner_private.google_projects(p_org) p on p.id=i.project_id
    left join lateral (
      select a.identity_data from auth.identities a
      where a.user_id=i.applicant_id and a.provider='google'
      order by a.created_at limit 1
    ) identity_row on true
    where i.organization_id=p_org
  ) row_data;
  return jsonb_build_object('invitations',coalesce(entries,'[]'::jsonb),'projects',coalesce(projects,'[]'::jsonb));
end;
$$;

create function public.google_update_invitation(p_org uuid,p_id uuid,p_permissions text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform planner_private.google_owner(p_org);
  update planner_private.google_client_invitations i
  set permissions=planner_private.google_permissions(p_permissions),changed_at=now()
  where i.organization_id=p_org and i.id=p_id and
    (i.status='accepted' or (i.status='open' and i.expires_at>now()));
  if not found then raise exception 'INVITATION_UNAVAILABLE'; end if;
end;
$$;

create function public.google_revoke_invitation(p_org uuid,p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform planner_private.google_owner(p_org);
  update planner_private.google_client_invitations i
  set status='revoked',changed_at=now()
  where i.organization_id=p_org and i.id=p_id and i.status in ('open','accepted');
  if not found then raise exception 'INVITATION_UNAVAILABLE'; end if;
end;
$$;

create function planner_private.require_google()
returns uuid language plpgsql stable set search_path = '' as $$
declare client_id uuid := auth.uid();
begin
  if client_id is null or not exists (
    select 1 from auth.identities a where a.user_id=client_id and a.provider='google'
      and a.identity_data->>'email_verified'='true'
  ) then
    raise exception 'GOOGLE_LOGIN_REQUIRED' using errcode='42501';
  end if;
  return client_id;
end;
$$;

create function public.google_request_access(p_token text,p_code text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  client_id uuid := planner_private.require_google();
  invitation planner_private.google_client_invitations;
  clean_code text := upper(regexp_replace(coalesce(p_code,''),'[[:space:]-]','','g'));
begin
  if not coalesce(p_token ~ '^[0-9a-f]{64}$',false) then raise exception 'INVITATION_UNAVAILABLE'; end if;
  select i.* into invitation from planner_private.google_client_invitations i
  join public.organizations o on o.id=i.organization_id and o.deleted_at is null
  where i.token_hash=sha256(convert_to(p_token,'UTF8')) for update of i;
  if not found or not exists (
    select 1 from planner_private.google_projects(invitation.organization_id) p where p.id=invitation.project_id
  ) then raise exception 'INVITATION_UNAVAILABLE'; end if;
  if invitation.status='accepted' and invitation.applicant_id=client_id then return; end if;
  if invitation.status<>'open' or invitation.expires_at<=now() then raise exception 'INVITATION_UNAVAILABLE'; end if;
  if invitation.code_hash is not null then
    if clean_code='' then raise exception 'INVITATION_CODE_REQUIRED'; end if;
    if clean_code !~ '^[0-9A-F]{12}$' or
      invitation.code_hash<>sha256(convert_to(p_token || ':' || clean_code,'UTF8')) then
      raise exception 'INVITATION_CODE_INVALID';
    end if;
  end if;
  update planner_private.google_client_invitations
  set applicant_id=client_id,status='accepted',changed_at=now() where id=invitation.id;
exception when unique_violation then
  raise exception 'EXISTING_GOOGLE_ACCESS';
end;
$$;

create function public.google_client_access()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  client_id uuid := planner_private.require_google();
  result jsonb;
begin
  select jsonb_agg(jsonb_build_object('organization',o.name,'project',p.name,'permissions',i.permissions)
    order by o.name,p.name,i.id) into result
  from planner_private.google_client_invitations i
  join public.organizations o on o.id=i.organization_id and o.deleted_at is null
  join lateral planner_private.google_projects(i.organization_id) p on p.id=i.project_id
  where i.applicant_id=client_id and i.status='accepted';
  return coalesce(result,'[]'::jsonb);
end;
$$;

revoke all on function public.google_create_invitation(uuid,text,text,text[],boolean),
  public.google_list_invitations(uuid),public.google_update_invitation(uuid,uuid,text[]),
  public.google_revoke_invitation(uuid,uuid),public.google_request_access(text,text),
  public.google_client_access() from public, anon;
grant execute on function public.google_create_invitation(uuid,text,text,text[],boolean),
  public.google_list_invitations(uuid),public.google_update_invitation(uuid,uuid,text[]),
  public.google_revoke_invitation(uuid,uuid),public.google_request_access(text,text),
  public.google_client_access() to authenticated;

commit;
