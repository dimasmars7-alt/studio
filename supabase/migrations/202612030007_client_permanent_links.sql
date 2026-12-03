begin;

-- New client links may be permanent. Existing links keep their original duration.
alter table planner_private.client_invitations
  drop constraint if exists client_invitations_access_days_check;
alter table planner_private.client_invitations
  add constraint client_invitations_access_days_check
  check (access_days in (0,1,7,30,90,365));

create or replace function public.client_create_invitation(
  p_org uuid,p_project text,p_label text,p_permissions text[],p_with_code boolean,
  p_access_days integer default 0,p_scope text default 'project'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  secret text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  access_code text;
  invitation planner_private.client_invitations;
  clean_scope text := coalesce(p_scope,'project');
begin
  perform planner_private.require_org_owner(p_org);
  if clean_scope not in ('project','organization') then raise exception 'INVALID_INVITATION_SCOPE'; end if;
  if p_access_days is null or p_access_days not in (0,1,7,30,90,365) then raise exception 'INVALID_ACCESS_DURATION'; end if;
  if p_access_days=0 and p_with_code is not true then raise exception 'CLIENT_CODE_REQUIRED'; end if;
  if clean_scope='project' and not exists (
    select 1 from planner_private.client_projects(p_org) where id=p_project
  ) then raise exception 'PROJECT_UNAVAILABLE'; end if;
  if clean_scope='organization' and not exists (
    select 1 from planner_private.client_projects(p_org)
  ) then raise exception 'PROJECT_UNAVAILABLE'; end if;
  if p_with_code is true then access_code := upper(left(replace(gen_random_uuid()::text,'-',''),16)); end if;
  insert into planner_private.client_invitations(organization_id,project_id,scope,token_hash,code_hash,label,permissions,access_days,expires_at)
  values(p_org,case when clean_scope='project' then p_project else null end,clean_scope,
    sha256(convert_to(secret,'UTF8')),
    case when access_code is null then null else sha256(convert_to(secret || ':' || access_code,'UTF8')) end,
    left(trim(coalesce(p_label,'')),120),planner_private.client_permissions(p_permissions),p_access_days,
    case when p_access_days=0 then now()+interval '100 years' else now()+interval '24 hours' end)
  returning * into invitation;
  return jsonb_build_object('token',secret,'code',access_code,'expires_at',invitation.expires_at,'access_days',invitation.access_days,'scope',invitation.scope);
end;
$$;

create or replace function public.client_claim_invitation(p_token text,p_code text default null)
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
  if not found or invitation.status not in ('open','accepted') or invitation.expires_at<=now()
    or (invitation.scope='project' and not exists (
      select 1 from planner_private.client_projects(invitation.organization_id) p where p.id=invitation.project_id
    ))
    or (invitation.scope='organization' and not exists (
      select 1 from planner_private.client_projects(invitation.organization_id)
    )) then
    raise exception 'INVITATION_UNAVAILABLE';
  end if;
  if invitation.code_hash is null then raise exception 'INVITATION_CODE_REQUIRED'; end if;
  if clean_code='' then raise exception 'INVITATION_CODE_REQUIRED'; end if;
  if clean_code !~ '^[0-9A-F]{16}$' or invitation.code_hash<>sha256(convert_to(p_token || ':' || clean_code,'UTF8')) then
    raise exception 'INVITATION_CODE_INVALID';
  end if;
  update planner_private.client_invitations set status='accepted',claimed_at=now(),changed_at=now() where id=invitation.id;
  session_expiration:=case when invitation.access_days=0 then now()+interval '100 years' else now()+make_interval(days=>invitation.access_days) end;
  insert into planner_private.client_sessions(invitation_id,token_hash,expires_at)
    values(invitation.id,sha256(convert_to(secret,'UTF8')),session_expiration);
  return jsonb_build_object('session',secret,'expires_at',session_expiration);
end;
$$;

revoke all on function public.client_create_invitation(uuid,text,text,text[],boolean,integer,text),
  public.client_claim_invitation(text,text) from public,anon;
grant execute on function public.client_create_invitation(uuid,text,text,text[],boolean,integer,text),
  public.client_claim_invitation(text,text) to authenticated,anon;

create or replace function public.client_portal_identity(p_sessions text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if coalesce(cardinality(p_sessions),0)>50 then raise exception 'TOO_MANY_CLIENT_SESSIONS'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'client_name',i.label,'project_id',p.id
  ) order by i.id,p.id),'[]'::jsonb) into result
  from unnest(coalesce(p_sessions,'{}'::text[])) supplied(token)
  join planner_private.client_sessions cs on supplied.token ~ '^[0-9a-f]{64}$'
    and cs.token_hash=sha256(convert_to(supplied.token,'UTF8')) and cs.expires_at>now()
  join planner_private.client_invitations i on i.id=cs.invitation_id and i.status='accepted'
  join lateral planner_private.client_projects(i.organization_id) p
    on i.scope='organization' or p.id=i.project_id;
  return result;
end;
$$;

revoke all on function public.client_portal_identity(text[]) from public,anon,authenticated;
grant execute on function public.client_portal_identity(text[]) to authenticated,anon;

commit;

