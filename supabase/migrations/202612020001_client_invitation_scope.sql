begin;

alter table planner_private.client_invitations
  add column scope text not null default 'project';
alter table planner_private.client_invitations
  alter column project_id drop not null;
alter table planner_private.client_invitations
  add constraint client_invitations_scope_check check (
    (scope = 'project' and project_id is not null) or
    (scope = 'organization' and project_id is null)
  );

drop function public.client_create_invitation(uuid,text,text,text[],boolean,integer);
create function public.client_create_invitation(
  p_org uuid,p_project text,p_label text,p_permissions text[],p_with_code boolean,
  p_access_days integer default 30,p_scope text default 'project'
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
  if p_access_days is null or p_access_days not in (1,7,30,90,365) then raise exception 'INVALID_ACCESS_DURATION'; end if;
  if clean_scope='project' and not exists (
    select 1 from planner_private.client_projects(p_org) where id=p_project
  ) then raise exception 'PROJECT_UNAVAILABLE'; end if;
  if clean_scope='organization' and not exists (
    select 1 from planner_private.client_projects(p_org)
  ) then raise exception 'PROJECT_UNAVAILABLE'; end if;
  if p_with_code is true then access_code := upper(left(replace(gen_random_uuid()::text,'-',''),16)); end if;
  insert into planner_private.client_invitations(organization_id,project_id,scope,token_hash,code_hash,label,permissions,access_days)
  values(p_org,case when clean_scope='project' then p_project else null end,clean_scope,
    sha256(convert_to(secret,'UTF8')),
    case when access_code is null then null else sha256(convert_to(secret || ':' || access_code,'UTF8')) end,
    left(trim(coalesce(p_label,'')),120),planner_private.client_permissions(p_permissions),p_access_days)
  returning * into invitation;
  return jsonb_build_object('token',secret,'code',access_code,'expires_at',invitation.expires_at,'access_days',invitation.access_days,'scope',invitation.scope);
end;
$$;

create or replace function public.client_list_invitations(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare entries jsonb; projects jsonb;
begin
  perform planner_private.require_org_owner(p_org);
  select coalesce(jsonb_agg(to_jsonb(p) order by p.name,p.id),'[]'::jsonb)
    into projects from planner_private.client_projects(p_org) p;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id),'[]'::jsonb)
    into entries from (
      select i.id,i.label,case when i.scope='organization' then 'Вся организация' else p.name end as project,
        i.scope,i.permissions,i.created_at,i.expires_at,i.access_days,
        i.code_hash is not null as with_code,
        case
          when i.status='open' and i.expires_at<=now() then 'expired'
          when i.status='accepted' and cs.expires_at<=now() then 'expired'
          else i.status
        end as status,
        cs.expires_at as access_expires_at,i.claimed_at
      from planner_private.client_invitations i
      left join planner_private.client_projects(p_org) p on p.id=i.project_id
      left join planner_private.client_sessions cs on cs.invitation_id=i.id
      where i.organization_id=p_org
    ) q;
  return jsonb_build_object('invitations',entries,'projects',projects);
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
  if not found or invitation.status<>'open' or invitation.expires_at<=now()
    or (invitation.scope='project' and not exists (
      select 1 from planner_private.client_projects(invitation.organization_id) p where p.id=invitation.project_id
    ))
    or (invitation.scope='organization' and not exists (
      select 1 from planner_private.client_projects(invitation.organization_id)
    )) then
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

create or replace function public.client_portal_data(p_sessions text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if coalesce(cardinality(p_sessions),0)>50 then raise exception 'TOO_MANY_CLIENT_SESSIONS'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'organization',o.name,'project',p.name,'scope',i.scope,'permissions',i.permissions,'expires_at',cs.expires_at,
    'data',planner_private.client_project_data(s.payload->'state',p.id,i.permissions)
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

revoke all on function public.client_create_invitation(uuid,text,text,text[],boolean,integer,text),
  public.client_list_invitations(uuid),public.client_update_invitation(uuid,uuid,text[]),
  public.client_revoke_invitation(uuid,uuid) from public,anon;
grant execute on function public.client_create_invitation(uuid,text,text,text[],boolean,integer,text),
  public.client_list_invitations(uuid),public.client_update_invitation(uuid,uuid,text[]),
  public.client_revoke_invitation(uuid,uuid) to authenticated;

commit;

body.invite-page:has(.client-layout){display:block;padding:0;background:#111719;color:#1b2227}
.client-layout{min-height:100vh;display:grid;grid-template-columns:270px minmax(0,1fr);background:#f4f0e8}
.client-sidebar{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;padding:24px 16px;background:#171d20;color:#f6f1e8}
.client-brand{display:flex;align-items:center;gap:12px;padding:4px 8px 26px;border-bottom:1px solid #394044}
.client-brand-mark{display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:#cf7754;color:#fff;font-weight:800}
.client-brand strong,.client-brand small,.client-sidebar-org small,.client-sidebar-org strong,.client-sidebar-org span{display:block}
.client-brand small{margin-top:4px;color:#c3b9ad}
.client-sidebar-org{padding:22px 8px 18px}.client-sidebar-org small{font-size:10px;letter-spacing:.12em;color:#d29272}.client-sidebar-org strong{margin:8px 0 4px}.client-sidebar-org span{font-size:13px;color:#c3b9ad}
.client-nav{display:grid;gap:5px}.client-nav button,.client-sidebar-actions button{display:flex;align-items:center;gap:12px;width:100%;padding:12px;border:0;border-radius:9px;background:transparent;color:#e8e2d9;text-align:left;font:inherit;cursor:pointer}.client-nav button span{width:24px;color:#e0a27e;text-align:center}.client-nav button.active,.client-nav button:hover{background:#333a3d;color:#fff}
.client-sidebar-actions{margin-top:auto;border-top:1px solid #394044;padding-top:12px}.client-sidebar-actions button:last-child{color:#d8b7a5}
.client-main{min-width:0;padding:38px clamp(20px,4vw,60px);overflow:auto}.client-workspace-head{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;padding-bottom:24px;border-bottom:1px solid #d8cfc2}.client-workspace-head .eyebrow{color:#bd6d4b;letter-spacing:.12em;font-size:12px}.client-workspace-head h1{margin:8px 0;font-size:clamp(28px,4vw,42px)}.client-workspace-head p{margin:0;color:#6b6d6c}.client-project-switch{display:grid;gap:6px;min-width:min(300px,100%);color:#72716c;font-size:13px}.client-project-switch select{padding:12px 14px;border:1px solid #d8cfc2;border-radius:10px;background:#fffdfa;color:#222;font:inherit}
.client-workspace-content{display:grid;gap:16px;padding-top:24px}.client-workspace-content .org-access-section{margin:0;padding:24px;border:1px solid #e1d7c9;border-radius:16px;background:#fffdfa;box-shadow:none}.client-workspace-content .org-access-section h2{margin-top:0}.client-workspace-content .client-data-section{padding:16px 0;border-top:1px solid #eee8df}.client-workspace-content .client-data-section h3{margin:0 0 12px}.client-workspace-content .client-data-list{padding-left:20px}.client-workspace-content .client-data-list li{padding:8px 0}.client-workspace-content .client-data-list small{display:block;color:#777;margin-top:3px}.client-workspace-content .client-data-list p{margin:5px 0;color:#555}
.client-layout .invite-message{margin:0 0 18px}.client-layout .client-empty{padding:26px;border:1px dashed #d8cfc2;border-radius:14px;background:#fffdfa;color:#6b6d6c}
@media(max-width:760px){.client-layout{grid-template-columns:1fr}.client-sidebar{position:static;height:auto;padding:14px}.client-brand{padding-bottom:12px}.client-sidebar-org{padding:12px 8px}.client-nav{display:flex;overflow:auto}.client-nav button{flex:0 0 auto;width:auto;white-space:nowrap}.client-sidebar-actions{display:flex;margin-top:12px}.client-sidebar-actions button{font-size:13px}.client-main{padding:24px 16px}.client-workspace-head{align-items:stretch;flex-direction:column}.client-project-switch{min-width:0}}

